/**
 * CI entry of the AI review. Two free reviewers read the diff, discuss when they disagree, post one
 * comment and set the status "ai-consensus". Run from a checkout of the base branch, so that a pull
 * request cannot change its own reviewers or rules.
 *
 * Needs `REPO`, `PR_NUMBER`, `GH_TOKEN`; at least one of `GROQ_API_KEY`, `CLAUDE_CODE_OAUTH_TOKEN`
 * or `ANTHROPIC_API_KEY` for a review.
 */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { $ } from "bun";
import {
  consensus,
  discussionPrompt,
  fitDiff,
  isSensitive,
  MARKER,
  needsDiscussion,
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
const number = env.PR_NUMBER;
if (!repo || !number) throw new Error("REPO and PR_NUMBER are required");

const OVERRIDE_LABEL = "override: ai-review";
/** The free Groq tier allows 8,000 tokens a minute, which includes the answer. */
const GROQ_DIFF_CHARS = 14_000;
const GROQ_RULES_CHARS = 3_000;
const CLAUDE_DIFF_CHARS = 300_000;
const GROQ_ATTEMPTS = 3;
const GROQ_MAX_WAIT_S = 90;

const api = async <T>(path: string): Promise<T> =>
  JSON.parse(await $`gh api ${path}`.quiet().text());

interface Pull {
  title: string;
  body: string | null;
  base: { ref: string };
  head: { sha: string };
  labels: { name: string }[];
}

const pull = await api<Pull>(`repos/${repo}/pulls/${number}`);
const diff =
  await $`gh api -H ${"Accept: application/vnd.github.diff"} ${`repos/${repo}/pulls/${number}`}`
    .quiet()
    .text();
const changed = splitDiff(diff).map((part) => part.file);
const read = async (path: string) => ((await Bun.file(path).exists()) ? Bun.file(path).text() : "");
const rules = [
  await read(".github/review/rules.md"),
  await read("VALUES.md"),
  await read("CLAUDE.md"),
].join("\n\n");

function request(diffChars: number): PullRequest {
  const fitted = fitDiff(diff, diffChars);
  return {
    title: pull.title,
    body: (pull.body ?? "").slice(0, 4000),
    base: pull.base.ref,
    diff: fitted.text,
    omitted: fitted.omitted,
  };
}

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
      return parseVerdict(data.choices?.[0]?.message?.content ?? "");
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

const reviewers: Reviewer[] = [];
if (env.GROQ_API_KEY) {
  const short = (await read(".github/review/rules.md")).slice(0, GROQ_RULES_CHARS);
  reviewers.push({ name: "Groq", chars: GROQ_DIFF_CHARS, rules: short, ask: groq });
}
const claudeConfigured = !!(env.CLAUDE_CODE_OAUTH_TOKEN || env.ANTHROPIC_API_KEY);
// "sensitive" saves subscription quota: Claude then only reads risky changes and releases.
const claudeNeeded =
  env.REVIEW_CLAUDE !== "sensitive" ||
  pull.base.ref === "main" ||
  !env.GROQ_API_KEY ||
  isSensitive(changed);
if (claudeConfigured && claudeNeeded) {
  reviewers.push({ name: "Claude", chars: CLAUDE_DIFF_CHARS, rules, ask: claude });
}

async function review(reviewer: Reviewer, prompt: (p: PullRequest) => string): Promise<Review> {
  try {
    const context = request(reviewer.chars);
    const system = systemPrompt(reviewer.rules, context.base);
    return { reviewer: reviewer.name, verdict: await reviewer.ask(system, prompt(context)) };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.log(`::warning::${reviewer.name} did not answer: ${message}`);
    return { reviewer: reviewer.name, verdict: null, error: message };
  }
}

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

/** Only a person with admin or maintain rights may overrule the reviewers. */
async function overruledBy(): Promise<string | null> {
  if (!pull.labels.some((label) => label.name === OVERRIDE_LABEL)) return null;
  interface Event {
    event: string;
    label?: { name: string };
    actor: { login: string; type: string };
  }
  const events = JSON.parse(
    await $`gh api ${`repos/${repo}/issues/${number}/events?per_page=100`}`.quiet().text(),
  ) as Event[];
  const added = events.findLast(
    (event) => event.event === "labeled" && event.label?.name === OVERRIDE_LABEL,
  );
  if (added?.actor.type !== "User") return null;
  const { role_name } = await api<{ role_name: string }>(
    `repos/${repo}/collaborators/${added.actor.login}/permission`,
  );
  return role_name === "admin" || role_name === "maintain" ? added.actor.login : null;
}

const overruled = await overruledBy();
const notes = [
  ...(overruled ? [`Overruled by a maintainer (${overruled}) with \`${OVERRIDE_LABEL}\`.`] : []),
  ...(reviewers.length
    ? []
    : [
        "No reviewer is configured. Add the secret `GROQ_API_KEY` or `CLAUDE_CODE_OAUTH_TOKEN`; until then nothing merges by itself.",
      ]),
];

const body = renderComment(first, final, notes);
const comments = JSON.parse(
  await $`gh api ${`repos/${repo}/issues/${number}/comments?per_page=100`}`.quiet().text(),
) as { id: number; body: string }[];
const existing = comments.find((comment) => comment.body.startsWith(MARKER));
const payload = new Response(JSON.stringify({ body }));
if (existing) {
  await $`gh api -X PATCH ${`repos/${repo}/issues/comments/${existing.id}`} --input - < ${payload}`.quiet();
} else {
  await $`gh api -X POST ${`repos/${repo}/issues/${number}/comments`} --input - < ${payload}`.quiet();
}

const result = overruled ? "pass" : consensus(final);
if (result !== "none") {
  const state = result === "pass" ? "success" : "failure";
  const description = overruled ? "Overruled by a maintainer" : `AI reviewers: ${result}`;
  await $`gh api -X POST ${`repos/${repo}/statuses/${pull.head.sha}`} -f state=${state} -f context=ai-consensus -f description=${description}`.quiet();
}

// A configured reviewer that never answered is a failed check, so that it can be run again.
const silent = reviewers.length > 0 && result === "none";
if (!reviewers.length) console.log("::warning::No AI reviewer configured");
process.exit(result === "block" || silent ? 1 : 0);
