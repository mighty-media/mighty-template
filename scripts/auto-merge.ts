/**
 * CI entry of the auto merge: looks at every open pull request into dev and merges the first one
 * that satisfies all rules. One per run, so that the next one is judged against a tested dev.
 * Needs `REPO` and `GH_TOKEN`.
 */
import {
  type Candidate,
  type ChangedFile,
  changesRequested,
  MANIFEST,
  newOrApprovedSpecs,
  type ReviewState,
  refusals,
} from "./lib/automerge.ts";
import { newLibraries } from "./lib/dependencies.ts";
import { github } from "./lib/github.ts";

const repo = process.env.REPO;
if (!repo) throw new Error("REPO is required");
const api = github(repo);

/** Workflows that "push" would have started; merges by Actions do not trigger them. */
const AFTER_MERGE = ["ci.yml", "live.yml"];
const HISTORY = 20;

interface Pull {
  number: number;
  title: string;
  draft: boolean;
  base: { ref: string; sha: string };
  head: { ref: string; sha: string; repo: { full_name: string } | null };
  labels: { name: string }[];
}

async function statusesOf(ref: string): Promise<Map<string, string>> {
  const { statuses } = await api.get<{ statuses: { context: string; state: string }[] }>(
    `commits/${ref}/status?per_page=100`,
  );
  return new Map(statuses.map((status) => [status.context, status.state]));
}

/** The newest commit on dev with a finished live test decides. */
async function devIsRed(): Promise<boolean> {
  const commits = await api.get<{ sha: string }[]>(`commits?sha=dev&per_page=${HISTORY}`);
  for (const { sha } of commits) {
    const state = (await statusesOf(sha)).get("live-tests");
    if (state === "success") return false;
    if (state === "failure" || state === "error") return true;
  }
  return false;
}

/** Libraries that the changed manifests bring in. */
async function addedLibraries(pull: Pull, files: readonly ChangedFile[]): Promise<string[]> {
  const added: string[] = [];
  for (const { filename, status } of files) {
    // Added and removed manifests are refused as a change of structure anyway.
    if (status !== "modified" || !MANIFEST.test(filename)) continue;
    const before = (await api.file(filename, pull.base.sha)) ?? "";
    const after = (await api.file(filename, pull.head.sha)) ?? "";
    added.push(...newLibraries(filename, before, after).map((name) => `${name} (${filename})`));
  }
  return added;
}

async function candidate(pull: Pull, red: boolean): Promise<Candidate> {
  const files = await api.all<{ filename: string; status: string; previous_filename?: string }>(
    `pulls/${pull.number}/files`,
  );
  const runs = await api.all<{ name: string; conclusion: string | null; started_at: string }>(
    `commits/${pull.head.sha}/check-runs`,
    "check_runs",
  );
  runs.sort((a, b) => a.started_at.localeCompare(b.started_at));
  const reviews = await api.all<ReviewState>(`pulls/${pull.number}/reviews`);
  const changed = files.map(
    (file): ChangedFile => ({
      filename: file.filename,
      status: file.status,
      previousFilename: file.previous_filename,
    }),
  );
  return {
    base: pull.base.ref,
    sameRepository: pull.head.repo?.full_name === repo,
    branch: pull.head.ref,
    draft: pull.draft,
    title: pull.title,
    labels: pull.labels.map((label) => label.name),
    files: changed,
    newDependencies: await addedLibraries(pull, changed),
    newOrApprovedSpecs: await newOrApprovedSpecs(
      changed,
      // The base branch as it is now: a spec may have been approved since the last push.
      (path) => api.file(path, pull.base.ref),
      (path) => api.file(path, pull.head.sha),
    ),
    checks: new Map(runs.map((run) => [run.name, run.conclusion])),
    statuses: await statusesOf(pull.head.sha),
    changesRequested: changesRequested(reviews),
    devIsRed: red,
  };
}

const red = await devIsRed();
for (const pull of await api.all<Pull>("pulls?state=open&base=dev")) {
  const reasons = refusals(await candidate(pull, red));
  if (reasons.length) {
    console.log(`#${pull.number}: ${reasons.join("; ")}`);
    continue;
  }
  // The sha makes GitHub refuse if someone pushed in the meantime.
  await api.send("PUT", `pulls/${pull.number}/merge`, {
    merge_method: "squash",
    sha: pull.head.sha,
    commit_title: `${pull.title} (#${pull.number})`,
  });
  console.log(`#${pull.number}: merged`);
  for (const workflow of AFTER_MERGE) {
    await api
      .send("POST", `actions/workflows/${workflow}/dispatches`, { ref: "dev" })
      .catch((error) => console.log(`::warning::${workflow} was not started: ${error.message}`));
  }
  break;
}
