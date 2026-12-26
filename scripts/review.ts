/**
 * CI entry of the AI review. Two free reviewers, Groq and a free model on OpenRouter, read the diff
 * and discuss when they disagree. Claude reads only what they may not settle alone (a release, a
 * sensitive change, a disagreement, a missing answer), and then it decides. One comment and the
 * status "ai-consensus". It runs from the default branch, so that a pull request cannot change its
 * own reviewers or rules.
 *
 * Needs `REPO`, `GH_TOKEN` and `PR_NUMBER`, or `HEAD_SHA` to review every open pull request at that
 * commit. A review needs `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `CLAUDE_CODE_OAUTH_TOKEN` or
 * `ANTHROPIC_API_KEY`.
 */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { github } from "./lib/github.ts";
import {
  decide,
  discussionPrompt,
  escalation,
  failure,
  fitDiff,
  freeModels,
  judgePrompt,
  type LabelEvent,
  type ListedFile,
  MARKER,
  needsClaude,
  needsDiscussion,
  OVERRIDE_LABEL,
  overruler,
  type PullRequest,
  type Push,
  parseVerdict,
  type Review,
  renderComment,
  systemPrompt,
  touchedPaths,
  userPrompt,
  VERDICT_SCHEMA,
  type Verdict,
  waitSeconds,
} from "./lib/review.ts";

const env = process.env;
const repo = env.REPO;
if (!repo) throw new Error("REPO is required");
const api = github(repo);

/** The free Groq tier allows 8,000 tokens a minute, which includes the answer. */
const GROQ_DIFF_CHARS = 14_000;
const GROQ_RULES_CHARS = 3_000;
/** For the models that can read a whole pull request. */
const LONG_DIFF_CHARS = 300_000;
const ATTEMPTS = 3;
const MAX_WAIT_S = 90;
/**
 * How long one answer may take, waits and retries included. Three in a row (the free reviewers,
 * their discussion, Claude) stay within the job's timeout.
 */
const ANSWER_MS = 8 * 60_000;
/** Reasoning counts into the answer, so it gets room to think. */
const OPENROUTER_TOKENS = 16_000;
const BODY_CHARS = 4000;

interface Pull {
  title: string;
  body: string | null;
  base: { ref: string };
  head: { sha: string; ref: string; repo: { full_name: string } | null };
  labels: { name: string }[];
}

const read = async (path: string) => ((await Bun.file(path).exists()) ? Bun.file(path).text() : "");

interface Completion {
  model?: string;
  choices?: { message?: { content?: string } }[];
  error?: { message?: string };
}

/** A chat completion of an OpenAI-compatible service; waits out its per-minute limit. */
async function chat(service: string, url: string, key: string, body: object): Promise<Completion> {
  const deadline = Date.now() + ANSWER_MS;
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url, {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())),
      body: JSON.stringify(body),
    });
    const answer = await response.text();
    if (response.ok) {
      const data = JSON.parse(answer) as Completion;
      // A provider can fail after the status line was sent.
      if (data.error) throw new Error(failure(service, response.status, answer));
      return data;
    }
    // The per-minute limit resets quickly, so waiting is enough; a used-up quota does not.
    const wait = waitSeconds(response.status, response.headers.get("retry-after"), MAX_WAIT_S);
    if (wait === null || attempt === ATTEMPTS || Date.now() + wait * 1000 >= deadline) {
      throw new Error(failure(service, response.status, answer));
    }
    await Bun.sleep(wait * 1000);
  }
}

const messages = (system: string, prompt: string) => [
  { role: "system", content: system },
  { role: "user", content: prompt },
];

async function groq(system: string, prompt: string): Promise<Verdict> {
  const url = "https://api.groq.com/openai/v1/chat/completions";
  const data = await chat("Groq", url, env.GROQ_API_KEY as string, {
    model: env.GROQ_MODEL || "openai/gpt-oss-120b",
    temperature: 0,
    max_completion_tokens: 2000,
    response_format: { type: "json_object" },
    messages: messages(system, prompt),
  });
  // The rule follows the request body into the answer; no key is built from it.
  return parseVerdict(data.choices?.[0]?.message?.content ?? ""); // nosemgrep
}

/** A free model on OpenRouter; its summary names the one that answered. */
async function openRouter(system: string, prompt: string): Promise<Verdict> {
  const models = freeModels(env.OPENROUTER_MODELS);
  if (!models.length) throw new Error("OPENROUTER_MODELS names no free model (ending in :free)");
  const url = "https://openrouter.ai/api/v1/chat/completions";
  const data = await chat("OpenRouter", url, env.OPENROUTER_API_KEY as string, {
    models,
    temperature: 0,
    max_completion_tokens: OPENROUTER_TOKENS,
    reasoning: { effort: "high" },
    response_format: { type: "json_object" },
    messages: messages(system, prompt),
  });
  const verdict = parseVerdict(data.choices?.[0]?.message?.content ?? ""); // nosemgrep
  return { ...verdict, summary: `(${data.model ?? models[0]}) ${verdict.summary}` };
}

/** Claude Code in print mode without any tool, in an empty directory: it can only answer. */
async function claude(system: string, prompt: string): Promise<Verdict> {
  const directory = await mkdtemp(join(tmpdir(), "review-"));
  try {
    const child = Bun.spawn(
      [
        "claude",
        "-p",
        "--output-format",
        "json",
        "--json-schema",
        JSON.stringify(VERDICT_SCHEMA),
        "--system-prompt",
        system,
        "--tools",
        "",
        "--strict-mcp-config",
        "--setting-sources",
        "",
        "--no-session-persistence",
        "--model",
        env.CLAUDE_REVIEW_MODEL || "sonnet",
      ],
      {
        cwd: directory,
        stdin: new TextEncoder().encode(prompt),
        stdout: "pipe",
        stderr: "pipe",
        timeout: ANSWER_MS,
      },
    );
    const output = await new Response(child.stdout).text();
    await child.exited;
    const result = JSON.parse(output);
    if (result.is_error) throw new Error(String(result.result).slice(0, 300));
    return parseVerdict(result.structured_output ?? result.result);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

interface Reviewer {
  name: string;
  chars: number;
  rules: string;
  ask: (system: string, prompt: string) => Promise<Verdict>;
}

/** Everything a reviewer with room to read is told. */
const allRules = async () =>
  [
    await read(".github/review/rules.md"),
    await read("VALUES.md"),
    await read("AGENTS.md"),
    await read("TOGETHER.md"),
  ].join("\n\n");

/** The reviewers of every pull request, as far as their keys are set. */
async function freeReviewers(): Promise<Reviewer[]> {
  const reviewers: Reviewer[] = [];
  if (env.GROQ_API_KEY) {
    const short = (await read(".github/review/rules.md")).slice(0, GROQ_RULES_CHARS);
    reviewers.push({ name: "Groq", chars: GROQ_DIFF_CHARS, rules: short, ask: groq });
  }
  if (env.OPENROUTER_API_KEY) {
    const rules = await allRules();
    reviewers.push({ name: "OpenRouter", chars: LONG_DIFF_CHARS, rules, ask: openRouter });
  }
  return reviewers;
}

/** Claude, which saves its subscription quota for what the free reviewers may not settle alone. */
async function judge(): Promise<Reviewer | undefined> {
  if (!env.CLAUDE_CODE_OAUTH_TOKEN && !env.ANTHROPIC_API_KEY) return undefined;
  return { name: "Claude", chars: LONG_DIFF_CHARS, rules: await allRules(), ask: claude };
}

/** Only a person with admin or maintain rights may overrule the reviewers. */
async function overruledBy(number: number, pull: Pull): Promise<string | null> {
  if (!pull.labels.some((label) => label.name === OVERRIDE_LABEL)) return null;
  const { repo: home, ref, sha } = pull.head;
  if (!home) return null;
  const events = await api.all<LabelEvent>(`issues/${number}/events`);
  const pushes = await api.get<Push[]>(
    `/repos/${home.full_name}/activity?ref=${encodeURIComponent(ref)}&per_page=100`,
  );
  const login = overruler(events, pushes, sha);
  if (!login) return null;
  const { role_name } = await api.get<{ role_name: string }>(`collaborators/${login}/permission`);
  return role_name === "admin" || role_name === "maintain" ? login : null;
}

async function postComment(number: number, body: string) {
  const comments = await api.all<{ id: number; body: string }>(`issues/${number}/comments`);
  const existing = comments.find((comment) => comment.body.startsWith(MARKER));
  if (existing) await api.send("PATCH", `issues/comments/${existing.id}`, { body });
  else await api.send("POST", `issues/${number}/comments`, { body });
}

/** Reviews one pull request. Returns `false` when the check should fail. */
async function reviewPull(number: number): Promise<boolean> {
  const pull = await api.get<Pull>(`pulls/${number}`);
  const diff = await api.diff(number);
  const base = pull.base.ref;
  const files = touchedPaths(await api.all<ListedFile>(`pulls/${number}/files`));
  const free = await freeReviewers();
  const claudeReviewer = await judge();
  // Looked up first, so that a failed lookup stops before any quota is spent.
  const overruled = await overruledBy(number, pull);

  const request = (diffChars: number): PullRequest => {
    const fitted = fitDiff(diff, diffChars);
    return {
      title: pull.title,
      body: (pull.body ?? "").slice(0, BODY_CHARS),
      base,
      diff: fitted.text,
      omitted: fitted.omitted,
    };
  };

  const review = async (
    reviewer: Reviewer,
    prompt: (p: PullRequest) => string,
  ): Promise<Review> => {
    try {
      const context = request(reviewer.chars);
      const system = systemPrompt(reviewer.rules, context.base);
      return { reviewer: reviewer.name, verdict: await reviewer.ask(system, prompt(context)) };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.log(`::warning::${reviewer.name} did not answer: ${message}`);
      return { reviewer: reviewer.name, verdict: null, error: message };
    }
  };

  const first = await Promise.all(free.map((reviewer) => review(reviewer, userPrompt)));
  let final = first;
  if (needsDiscussion(first)) {
    final = await Promise.all(
      free.map(async (reviewer, index) => {
        const own = first[index]?.verdict;
        if (!own) return first[index] as Review;
        const others = first.filter((_, other) => other !== index);
        const second = await review(reviewer, (p) => discussionPrompt(p, own, others));
        // Without a second answer the first one stands.
        return second.verdict ? second : (first[index] as Review);
      }),
    );
  }

  // Asked only now, so that its quota is spent only where it is needed.
  const always = env.REVIEW_CLAUDE === "always";
  const reasons = escalation({ base, files, free: final, always });
  const claudeReview =
    claudeReviewer && reasons.length
      ? await review(claudeReviewer, (context) => judgePrompt(context, final))
      : undefined;
  const needed = needsClaude({ base, files, always });
  const silentClaude = !!claudeReview && !claudeReview.verdict;

  const configured = free.length + (claudeReviewer ? 1 : 0);
  const stale = !overruled && pull.labels.some((label) => label.name === OVERRIDE_LABEL);
  const notes = [
    ...(overruled ? [`Overruled by a maintainer (${overruled}) with \`${OVERRIDE_LABEL}\`.`] : []),
    ...(stale
      ? [
          `\`${OVERRIDE_LABEL}\` does not count here: a maintainer has to add it after the last push.`,
        ]
      : []),
    ...(claudeReview ? [`Claude was asked, because ${reasons.join("; ")}.`] : []),
    ...(silentClaude && needed
      ? ["Claude has to read this change and did not answer: run the check again."]
      : []),
    ...(claudeReviewer && !claudeReview
      ? ["Claude was not needed: the free reviewers agree and nothing sensitive changed."]
      : []),
    ...(configured
      ? []
      : [
          "No reviewer is configured. Add the secret `GROQ_API_KEY`, `OPENROUTER_API_KEY` or `CLAUDE_CODE_OAUTH_TOKEN`; until then nothing merges by itself.",
        ]),
  ];
  const result = overruled ? "pass" : decide(final, claudeReview, needed);
  // A newer push has its own run: one that finishes late must not overwrite that comment.
  const { head } = await api.get<Pull>(`pulls/${number}`);
  if (head.sha === pull.head.sha) {
    await postComment(number, renderComment(result, first, final, notes, claudeReview));
  }

  const state = { pass: "success", block: "failure", none: "error" }[result];
  if (configured || overruled) {
    const silent = silentClaude ? "Claude" : "No reviewer";
    await api.send("POST", `statuses/${pull.head.sha}`, {
      state,
      context: "ai-consensus",
      description: overruled
        ? "Overruled by a maintainer"
        : result === "none"
          ? `${silent} did not answer: run the check again`
          : `AI reviewers: ${result}${claudeReview?.verdict ? " (Claude decided)" : ""}`,
      target_url: env.RUN_URL,
    });
  } else {
    console.log("::warning::No AI reviewer configured");
  }
  // A configured reviewer that never answered fails the check, so that it can be run again.
  return state === "success" || !configured;
}

/** The pull request named, or every open one whose newest commit was tested. */
async function targets(): Promise<number[]> {
  if (env.PR_NUMBER) return [Number(env.PR_NUMBER)];
  if (!env.HEAD_SHA) throw new Error("PR_NUMBER or HEAD_SHA is required");
  const open = await api.all<{ number: number; draft: boolean; head: { sha: string } }>(
    "pulls?state=open",
  );
  return open.filter((p) => p.head.sha === env.HEAD_SHA && !p.draft).map((p) => p.number);
}

let passed = true;
// One after another: the free tiers allow only a few requests a minute.
for (const number of await targets()) passed = (await reviewPull(number)) && passed;
process.exit(passed ? 0 : 1);
