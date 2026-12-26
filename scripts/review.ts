/**
 * CI entry of the AI review. Two free reviewers read the diff, discuss when they disagree, post one
 * comment and set the status "ai-consensus". It runs from the default branch, so that a pull request
 * cannot change its own reviewers or rules.
 *
 * Needs `REPO`, `GH_TOKEN` and `PR_NUMBER`, or `HEAD_SHA` to review every open pull request at that
 * commit. A review needs `GROQ_API_KEY`, `CLAUDE_CODE_OAUTH_TOKEN` or `ANTHROPIC_API_KEY`.
 */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { github } from "./lib/github.ts";
import {
  consensus,
  discussionPrompt,
  fitDiff,
  isSensitive,
  type LabelEvent,
  MARKER,
  needsDiscussion,
  OVERRIDE_LABEL,
  overruler,
  type PullRequest,
  parseVerdict,
  type Review,
  renderComment,
  splitDiff,
  systemPrompt,
  userPrompt,
  VERDICT_SCHEMA,
  type Verdict,
} from "./lib/review.ts";

const env = process.env;
const repo = env.REPO;
if (!repo) throw new Error("REPO is required");
const api = github(repo);

/** The free Groq tier allows 8,000 tokens a minute, which includes the answer. */
const GROQ_DIFF_CHARS = 14_000;
const GROQ_RULES_CHARS = 3_000;
const CLAUDE_DIFF_CHARS = 300_000;
const GROQ_ATTEMPTS = 3;
const GROQ_MAX_WAIT_S = 90;
const BODY_CHARS = 4000;

interface Pull {
  title: string;
  body: string | null;
  base: { ref: string };
  head: { sha: string };
  labels: { name: string }[];
}

const read = async (path: string) => ((await Bun.file(path).exists()) ? Bun.file(path).text() : "");

async function groq(system: string, prompt: string): Promise<Verdict> {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        authorization: `Bearer ${env.GROQ_API_KEY}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: env.GROQ_MODEL || "openai/gpt-oss-120b",
        temperature: 0,
        max_completion_tokens: 2000,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: system },
          { role: "user", content: prompt },
        ],
      }),
    });
    if (response.ok) {
      const data = await response.json();
      // The rule follows the request body into the answer; no key is built from it.
      return parseVerdict(data.choices?.[0]?.message?.content ?? ""); // nosemgrep
    }
    // The per-minute limit resets quickly, so waiting is enough.
    if (response.status !== 429 || attempt === GROQ_ATTEMPTS) {
      throw new Error(`Groq answered ${response.status}`);
    }
    const wait = Number(response.headers.get("retry-after") || 60);
    await Bun.sleep(Math.min(wait, GROQ_MAX_WAIT_S) * 1000);
  }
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
      { cwd: directory, stdin: new TextEncoder().encode(prompt), stdout: "pipe", stderr: "pipe" },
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

async function reviewersFor(base: string, changed: readonly string[]): Promise<Reviewer[]> {
  const rules = await read(".github/review/rules.md");
  const reviewers: Reviewer[] = [];
  if (env.GROQ_API_KEY) {
    const short = rules.slice(0, GROQ_RULES_CHARS);
    reviewers.push({ name: "Groq", chars: GROQ_DIFF_CHARS, rules: short, ask: groq });
  }
  const claudeConfigured = !!(env.CLAUDE_CODE_OAUTH_TOKEN || env.ANTHROPIC_API_KEY);
  // "sensitive" saves subscription quota: Claude then only reads risky changes and releases.
  const claudeNeeded =
    env.REVIEW_CLAUDE !== "sensitive" ||
    base === "main" ||
    !env.GROQ_API_KEY ||
    isSensitive(changed);
  if (claudeConfigured && claudeNeeded) {
    const all = [rules, await read("VALUES.md"), await read("AGENTS.md")].join("\n\n");
    reviewers.push({ name: "Claude", chars: CLAUDE_DIFF_CHARS, rules: all, ask: claude });
  }
  return reviewers;
}

/** When CI last started for a commit, which is when it was last pushed. */
async function pushedAt(sha: string): Promise<string | undefined> {
  const { workflow_runs } = await api.get<{ workflow_runs: { created_at: string }[] }>(
    `actions/workflows/ci.yml/runs?head_sha=${sha}&event=pull_request&per_page=100`,
  );
  return workflow_runs
    .map((run) => run.created_at)
    .sort()
    .at(-1);
}

/** Only a person with admin or maintain rights may overrule the reviewers. */
async function overruledBy(number: number, pull: Pull): Promise<string | null> {
  if (!pull.labels.some((label) => label.name === OVERRIDE_LABEL)) return null;
  const events = await api.all<LabelEvent>(`issues/${number}/events`);
  const login = overruler(events, await pushedAt(pull.head.sha));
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
  const changed = splitDiff(diff).map((part) => part.file);
  const reviewers = await reviewersFor(pull.base.ref, changed);

  const request = (diffChars: number): PullRequest => {
    const fitted = fitDiff(diff, diffChars);
    return {
      title: pull.title,
      body: (pull.body ?? "").slice(0, BODY_CHARS),
      base: pull.base.ref,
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

  const first = await Promise.all(reviewers.map((reviewer) => review(reviewer, userPrompt)));
  let final = first;
  if (needsDiscussion(first)) {
    final = await Promise.all(
      reviewers.map(async (reviewer, index) => {
        const own = first[index]?.verdict;
        if (!own) return first[index] as Review;
        const others = first.filter((_, other) => other !== index);
        const second = await review(reviewer, (p) => discussionPrompt(p, own, others));
        // Without a second answer the first one stands.
        return second.verdict ? second : (first[index] as Review);
      }),
    );
  }

  const overruled = await overruledBy(number, pull);
  const stale = !overruled && pull.labels.some((label) => label.name === OVERRIDE_LABEL);
  const notes = [
    ...(overruled ? [`Overruled by a maintainer (${overruled}) with \`${OVERRIDE_LABEL}\`.`] : []),
    ...(stale
      ? [
          `\`${OVERRIDE_LABEL}\` does not count here: a maintainer has to add it after the last push.`,
        ]
      : []),
    ...(reviewers.length
      ? []
      : [
          "No reviewer is configured. Add the secret `GROQ_API_KEY` or `CLAUDE_CODE_OAUTH_TOKEN`; until then nothing merges by itself.",
        ]),
  ];
  await postComment(number, renderComment(first, final, notes));

  const result = overruled ? "pass" : consensus(final);
  const state = { pass: "success", block: "failure", none: "error" }[result];
  if (reviewers.length || overruled) {
    await api.send("POST", `statuses/${pull.head.sha}`, {
      state,
      context: "ai-consensus",
      description: overruled
        ? "Overruled by a maintainer"
        : result === "none"
          ? "No reviewer answered: run the check again"
          : `AI reviewers: ${result}`,
      target_url: env.RUN_URL,
    });
  } else {
    console.log("::warning::No AI reviewer configured");
  }
  // A configured reviewer that never answered fails the check, so that it can be run again.
  return state === "success" || !reviewers.length;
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
