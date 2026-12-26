/**
 * CI entry of the auto merge: looks at every open pull request into dev and merges the first one
 * that satisfies all rules. One per run, so that the next one is judged against a tested dev.
 * Needs `REPO` and `GH_TOKEN`.
 */
import { $ } from "bun";
import { type Candidate, type ChangedFile, refusals } from "./lib/automerge.ts";

const repo = process.env.REPO;
if (!repo) throw new Error("REPO is required");

/** Workflows that "push" would have started; merges by Actions do not trigger them. */
const AFTER_MERGE = ["ci.yml", "deploy.yml", "live.yml"];
const HISTORY = 20;

const api = async <T>(path: string): Promise<T> =>
  JSON.parse(await $`gh api ${path}`.quiet().text());

async function pages<T>(path: string, key?: string): Promise<T[]> {
  const all: T[] = [];
  for (let page = 1; ; page++) {
    const separator = path.includes("?") ? "&" : "?";
    const answer = await api<T[] | Record<string, T[]>>(
      `${path}${separator}per_page=100&page=${page}`,
    );
    const items = Array.isArray(answer) ? answer : (answer[key ?? ""] ?? []);
    all.push(...items);
    if (items.length < 100) return all;
  }
}

interface Pull {
  number: number;
  title: string;
  draft: boolean;
  base: { ref: string };
  head: { ref: string; sha: string; repo: { full_name: string } | null };
  labels: { name: string }[];
}

async function statusesOf(ref: string): Promise<Map<string, string>> {
  const { statuses } = await api<{ statuses: { context: string; state: string }[] }>(
    `repos/${repo}/commits/${ref}/status?per_page=100`,
  );
  return new Map(statuses.map((status) => [status.context, status.state]));
}

/** The newest commit on dev with a finished live test decides. */
async function devIsRed(): Promise<boolean> {
  const commits = await api<{ sha: string }[]>(`repos/${repo}/commits?sha=dev&per_page=${HISTORY}`);
  for (const { sha } of commits) {
    const state = (await statusesOf(sha)).get("live-tests");
    if (state === "success") return false;
    if (state === "failure" || state === "error") return true;
  }
  return false;
}

async function candidate(pull: Pull, red: boolean): Promise<Candidate> {
  const files = await pages<{ filename: string; status: string; previous_filename?: string }>(
    `repos/${repo}/pulls/${pull.number}/files`,
  );
  const runs = await pages<{ name: string; conclusion: string | null; started_at: string }>(
    `repos/${repo}/commits/${pull.head.sha}/check-runs`,
    "check_runs",
  );
  runs.sort((a, b) => a.started_at.localeCompare(b.started_at));
  const reviews = await pages<{ state: string; user: { login: string } | null }>(
    `repos/${repo}/pulls/${pull.number}/reviews`,
  );
  // The last approval or request for changes of each reviewer counts.
  const verdicts = new Map<string, string>();
  for (const review of reviews) {
    if (review.state !== "COMMENTED") verdicts.set(review.user?.login ?? "", review.state);
  }
  return {
    base: pull.base.ref,
    sameRepository: pull.head.repo?.full_name === repo,
    branch: pull.head.ref,
    draft: pull.draft,
    title: pull.title,
    labels: pull.labels.map((label) => label.name),
    files: files.map(
      (file): ChangedFile => ({
        filename: file.filename,
        status: file.status,
        previousFilename: file.previous_filename,
      }),
    ),
    checks: new Map(runs.map((run) => [run.name, run.conclusion])),
    statuses: await statusesOf(pull.head.sha),
    changesRequested: [...verdicts.values()].includes("CHANGES_REQUESTED"),
    devIsRed: red,
  };
}

const red = await devIsRed();
for (const pull of await pages<Pull>(`repos/${repo}/pulls?state=open&base=dev`)) {
  const reasons = refusals(await candidate(pull, red));
  if (reasons.length) {
    console.log(`#${pull.number}: ${reasons.join("; ")}`);
    continue;
  }
  const title = `${pull.title} (#${pull.number})`;
  // The sha makes GitHub refuse if someone pushed in the meantime.
  await $`gh api -X PUT ${`repos/${repo}/pulls/${pull.number}/merge`} -f merge_method=squash -f sha=${pull.head.sha} -f commit_title=${title}`.quiet();
  console.log(`#${pull.number}: merged`);
  for (const workflow of AFTER_MERGE) {
    await $`gh api -X POST ${`repos/${repo}/actions/workflows/${workflow}/dispatches`} -f ref=dev`
      .quiet()
      .nothrow();
  }
  break;
}
