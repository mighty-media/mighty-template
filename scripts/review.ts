/**
 * CI entry of the AI review. Two free reviewers read the diff, with reserves for one that gives no
 * verdict, and discuss when one of them blocks. Claude reads only what they may not settle alone (a
 * release, a sensitive change, a disagreement, too few verdicts), and then it decides. One comment
 * per reviewed commit and the status "ai-consensus". It runs from the default branch, so that a
 * pull request cannot change its own reviewers or rules.
 *
 * Needs `REPO`, `GH_TOKEN` and `PR_NUMBER`, or `HEAD_SHA` to review every open pull request at that
 * commit. A review needs `GROQ_API_KEY`, `OPENROUTER_API_KEY`,
 * `CLOUDFLARE_API_TOKEN` with `CLOUDFLARE_ACCOUNT_ID`, `CLAUDE_CODE_OAUTH_TOKEN` or
 * `ANTHROPIC_API_KEY`.
 *
 * With `PROBE=true` it reviews nothing and only says which free reviewers answer.
 */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { github } from "./lib/github.ts";
import { handover } from "./lib/handover.ts";
import {
  blockedMeanwhile,
  CONSENSUS,
  type Comment,
  type CommitStatus,
  changedKeys,
  decide,
  discussionPrompt,
  englishSources,
  escalation,
  failure,
  fingerprint,
  fitDiff,
  fitSources,
  isTranslation,
  judgePrompt,
  keptVerdict,
  type LabelEvent,
  type ListedFile,
  needsClaude,
  needsDiscussion,
  OVERRIDE_LABEL,
  overruler,
  type PostedStatus,
  type PullRequest,
  type Push,
  parseVerdict,
  planComment,
  type Review,
  renderComment,
  stamped,
  systemPrompt,
  touchedPaths,
  userPrompt,
  VERDICT_SCHEMA,
  VERDICTS_NEEDED,
  type Verdict,
  waitSeconds,
} from "./lib/review.ts";
import {
  freeServices,
  inTurn,
  LONG_DIFF_CHARS,
  probe,
  type Service,
  withoutSecrets,
} from "./lib/reviewers.ts";
import { LIST_PAGE } from "./lib/together.ts";

const env = process.env;
const repo = env.REPO;
if (!repo) throw new Error("REPO is required");
const api = github(repo);

/** How much of the review rules fits into a request that has to stay small. */
const SHORT_RULES_CHARS = 3_000;
const ATTEMPTS = 3;
const MAX_WAIT_S = 90;
/**
 * How long one answer may take, waits and retries included. Four in a row (the first two reviewers,
 * the reserve, their discussion, Claude) stay within the job's timeout.
 */
const ANSWER_MS = 8 * 60_000;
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

/** Asks one free reviewer; its summary names the model that answered. */
async function askService(service: Service, system: string, prompt: string): Promise<Verdict> {
  const { url, model, body } = service.request();
  const data = await chat(service.name, url, service.key, {
    ...body,
    messages: messages(system, prompt),
  });
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error(`${service.name} sent an empty answer`);
  // The rule follows the request body into the answer; no key is built from it.
  const verdict = parseVerdict(content); // nosemgrep
  return { ...verdict, summary: `(${data.model ?? model}) ${verdict.summary}` };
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
    await read(LIST_PAGE),
  ].join("\n\n");

/** The free reviewers that are set up, in the order in which they are asked. */
async function freeReviewers(): Promise<Reviewer[]> {
  const rules = {
    all: await allRules(),
    short: (await read(".github/review/rules.md")).slice(0, SHORT_RULES_CHARS),
  };
  return freeServices(env).map((service) => ({
    name: service.name,
    chars: service.diffChars,
    rules: rules[service.rules],
    ask: (system, prompt) => askService(service, system, prompt),
  }));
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

const handOver = handover();

const post = async (sha: string, state: string, description: string) => {
  await api.send("POST", `statuses/${sha}`, {
    state,
    context: CONSENSUS,
    description,
    target_url: env.RUN_URL,
  });
  await handOver({ sha, context: CONSENSUS, state, description });
};

/**
 * Keeps the pass of the commit before an update that only brought in the base branch, such as one of
 * the merge queue: asking again would cost quota and could turn a pass into a block. Only on the
 * first run of such a commit, so that running the check again asks the reviewers, and never for a
 * release.
 */
async function keep(pull: Pull, print: string, now: readonly CommitStatus[]): Promise<boolean> {
  if (pull.base.ref !== "dev" || now.some((status) => status.context === CONSENSUS)) return false;
  const { parents } = await api.get<{ parents: { sha: string }[] }>(`commits/${pull.head.sha}`);
  const [before, merged] = parents;
  if (!before || !merged) return false;
  const earlier = await api.get<PostedStatus[]>(`commits/${before.sha}/statuses?per_page=100`);
  if (!keptVerdict(earlier, print)) return false;
  const description = `AI reviewers: pass, unchanged since ${before.sha.slice(0, 7)}`;
  await post(pull.head.sha, "success", stamped(description, print));
  console.log(`Kept the verdict of ${before.sha}: the update changed nothing to review`);
  return true;
}

async function postComment(number: number, sha: string, text: string) {
  const comments = await api.all<Comment>(`issues/${number}/comments`);
  const { update, body, outdated } = planComment(comments, sha, text);
  if (update) await api.send("PATCH", `issues/comments/${update}`, { body });
  else await api.send("POST", `issues/${number}/comments`, { body });
  for (const old of outdated) {
    // Folding is tidying up: it must not keep the status from being written.
    await api
      .send("PATCH", `issues/comments/${old.id}`, { body: old.body })
      .catch((error) => console.log(`::warning::Could not fold an older review: ${error.message}`));
  }
}

/** A message file of the pull request; empty when it is missing or broken (CI then fails). */
async function messageFile(file: string, ref: string): Promise<Record<string, unknown>> {
  try {
    return JSON.parse((await api.file(file, ref)) ?? "{}");
  } catch {
    return {};
  }
}

/** The English source of everything the pull request translates. */
async function translationSources(files: readonly string[], pull: Pull): Promise<string[]> {
  const translations = files.filter(isTranslation);
  if (!translations.length) return [];
  const keys = await Promise.all(
    translations.map(async (file) =>
      changedKeys(await messageFile(file, pull.base.ref), await messageFile(file, pull.head.sha)),
    ),
  );
  return englishSources(keys.flat(), await messageFile("messages/en.json", pull.head.sha));
}

/** Reviews one pull request. Returns `false` when the check should fail. */
async function reviewPull(number: number): Promise<boolean> {
  const pull = await api.get<Pull>(`pulls/${number}`);
  const diff = await api.diff(number);
  const base = pull.base.ref;
  const files = touchedPaths(await api.all<ListedFile>(`pulls/${number}/files`));
  const statuses = () => api.get<CommitStatus[]>(`commits/${pull.head.sha}/statuses?per_page=100`);
  const before = await statuses();
  const always = env.REVIEW_CLAUDE === "always";
  const print = fingerprint({
    system: systemPrompt(await allRules(), base),
    title: pull.title,
    body: pull.body ?? "",
    diff,
    always,
  });
  if (await keep(pull, print, before)) return true;
  const free = await freeReviewers();
  const claudeReviewer = await judge();
  // Looked up first, so that a failed lookup stops before any quota is spent.
  const overruled = await overruledBy(number, pull);

  const sources = await translationSources(files, pull);
  const request = (diffChars: number): PullRequest => {
    // At most half of the room for the sources, so that the change itself stays readable.
    const english = fitSources(sources, diffChars / 2);
    const fitted = fitDiff(diff, diffChars - english.join("\n").length);
    return {
      title: pull.title,
      body: (pull.body ?? "").slice(0, BODY_CHARS),
      base,
      diff: fitted.text,
      omitted: fitted.omitted,
      english,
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
      const message = withoutSecrets(error instanceof Error ? error.message : String(error), env);
      console.log(`::warning::${reviewer.name} did not answer: ${message}`);
      return { reviewer: reviewer.name, verdict: null, error: message };
    }
  };

  const first = await inTurn(free, VERDICTS_NEEDED, (reviewer) => review(reviewer, userPrompt));
  let final = first;
  if (needsDiscussion(first)) {
    final = await Promise.all(
      first.map(async (answer, index) => {
        const own = answer.verdict;
        if (!own) return answer;
        const others = first.filter((_, other) => other !== index);
        const reviewer = free[index] as Reviewer;
        const second = await review(reviewer, (p) => discussionPrompt(p, own, others));
        // Without a second answer the first one stands.
        return second.verdict ? second : answer;
      }),
    );
  }

  // Asked only now, so that its quota is spent only where it is needed.
  const reasons = escalation({ base, files, free: final, always });
  const claudeReview =
    claudeReviewer && reasons.length
      ? await review(claudeReviewer, (context) => judgePrompt(context, final))
      : undefined;
  const needed = needsClaude({ base, files, always });
  const silentClaude = !!claudeReview && !claudeReview.verdict;

  const configured = free.length + (claudeReviewer ? 1 : 0);
  const result = overruled ? "pass" : decide(final, claudeReview, needed);
  const stale = !overruled && pull.labels.some((label) => label.name === OVERRIDE_LABEL);
  const unanswered = silentClaude && needed;
  const notes = [
    ...(overruled ? [`Overruled by a maintainer (${overruled}) with \`${OVERRIDE_LABEL}\`.`] : []),
    ...(stale
      ? [
          `\`${OVERRIDE_LABEL}\` does not count here: a maintainer has to add it after the last push.`,
        ]
      : []),
    ...(claudeReview ? [`Claude was asked, because ${reasons.join("; ")}.`] : []),
    ...(unanswered
      ? ["Claude has to read this change and did not answer: run the check again."]
      : []),
    ...(result === "none" && !unanswered && configured
      ? [
          configured < VERDICTS_NEEDED
            ? "A change passes only with two verdicts: add a second reviewer key, or let a person decide."
            : "A change passes only with two verdicts: run the check again, or let a person decide.",
        ]
      : []),
    ...(claudeReviewer && !claudeReview
      ? ["Claude was not needed: the free reviewers agree and nothing sensitive changed."]
      : []),
    ...(configured
      ? []
      : [
          "No reviewer is configured. Add two of the secrets `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `CLOUDFLARE_API_TOKEN` (with `CLOUDFLARE_ACCOUNT_ID`) or `CLAUDE_CODE_OAUTH_TOKEN`; until then nothing merges by itself.",
        ]),
  ];
  // A run that finishes late must not undo a newer one: not the block it gave, and not the comment
  // of a newer push.
  const blockedSince = async () => blockedMeanwhile(before, await statuses());
  // Where the look fails, only a pass is held back: an error must still replace an older success.
  const late =
    !overruled && result !== "block" && (await blockedSince().catch(() => result === "pass"));
  if (late) {
    console.log("::warning::Another run blocked this commit meanwhile; its verdict stands");
    return false;
  }
  const { head } = await api.get<Pull>(`pulls/${number}`);
  if (head.sha === pull.head.sha) {
    const comment = renderComment(pull.head.sha, result, first, final, notes, claudeReview);
    await postComment(number, pull.head.sha, comment);
  }

  const state = { pass: "success", block: "failure", none: "error" }[result];
  if (configured || overruled) {
    const missing = unanswered ? "Claude did not answer" : "Too few reviewers answered";
    const description = overruled
      ? "Overruled by a maintainer"
      : result === "none"
        ? `${missing}: run the check again`
        : `AI reviewers: ${result}${claudeReview?.verdict ? " (Claude decided)" : ""}`;
    await post(
      pull.head.sha,
      state,
      state === "success" ? stamped(description, print) : description,
    );
    // A block can arrive between the look above and the pass just written.
    if (state === "success" && !overruled) {
      const blocked = await blockedSince().catch(() => undefined);
      if (blocked !== false) {
        await (blocked
          ? post(pull.head.sha, "failure", "Blocked by another run")
          : post(pull.head.sha, "error", "Could not look for a block: run the check again"));
        return false;
      }
    }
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

/** A request small enough to cost next to nothing, answered in the form of a verdict. */
async function ping(service: Service): Promise<string> {
  const system = `Answer with this JSON only, fitting this schema: ${JSON.stringify(VERDICT_SCHEMA)}`;
  const verdict = await askService(service, system, "Pass with the summary `ready`, no findings.");
  return verdict.summary;
}

if (env.PROBE === "true") {
  const { passed, lines } = await probe(env, ping);
  for (const line of lines) console.log(line);
  process.exit(passed ? 0 : 1);
}

let passed = true;
// One after another: the free tiers allow only a few requests a minute.
for (const number of await targets()) passed = (await reviewPull(number)) && passed;
process.exit(passed ? 0 : 1);
