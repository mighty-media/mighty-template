/**
 * CI entry of the auto merge: judges every open pull request into dev. By itself it squashes the
 * first one that may merge, one per run, so that the next one is judged against a tested dev. With
 * `MERGE_QUEUE=mergify` it merges nothing and says in the status "merge-rules" what the queue may
 * merge (specs/0094). Needs `REPO` and `GH_TOKEN`.
 */

import { appendFile } from "node:fs/promises";
import { startAfterMerge } from "./lib/after-merge.ts";
import {
  ACTIVITY_PAGE,
  APPROVAL_LABEL,
  approver,
  type Candidate,
  type ChangedFile,
  changesRequested,
  liveVerdict,
  MANIFEST,
  newOrApprovedSpecs,
  proven,
  queueStatus,
  type ReviewState,
  RULES_STATUS,
  refusals,
  refusedByGitHub,
  withLabels,
} from "./lib/automerge.ts";
import { changedScripts, majorUpdates, newLibraries } from "./lib/dependencies.ts";
import { github } from "./lib/github.ts";
import { handover } from "./lib/handover.ts";
import type { Relayed } from "./lib/proof.ts";
import type { LabelEvent, PostedStatus, Push } from "./lib/review.ts";

const repo = process.env.REPO;
if (!repo) throw new Error("REPO is required");
const api = github(repo);
const queued = process.env.MERGE_QUEUE === "mergify";
// Without the queue the workflow does not even start when the auto merge is off.
const switchedOff = process.env.AUTO_MERGE === "off";
// With the App of verify.yml only its results count, and only its "merge-rules" opens the branch.
const writer = process.env.PROOF_APP_SLUG ? `${process.env.PROOF_APP_SLUG}[bot]` : null;
const handOver = handover();
const forTheApp: Relayed[] = [];

const HISTORY = 20;

interface Pull {
  number: number;
  title: string;
  draft: boolean;
  user: { login: string };
  base: { ref: string; sha: string };
  head: { ref: string; sha: string; repo: { full_name: string } | null };
  labels: { name: string }[];
}

interface Status {
  context: string;
  state: string;
  description: string | null;
}

async function statusesOf(ref: string): Promise<Status[]> {
  const { statuses } = await api.get<{ statuses: Status[] }>(`commits/${ref}/status?per_page=100`);
  return statuses;
}

/** The newest commit on dev with a finished live test decides. */
async function devIsRed(): Promise<boolean> {
  const commits = await api.get<{ sha: string }[]>(`commits?sha=dev&per_page=${HISTORY}`);
  for (const { sha } of commits) {
    // The list, not the combined status: only it says who wrote a status.
    const posted = await api.get<PostedStatus[]>(`commits/${sha}/statuses?per_page=100`);
    const verdict = liveVerdict(posted, writer);
    if (verdict) return verdict === "red";
  }
  return false;
}

/** The names that `find` reports for the changed manifests. */
async function inManifests(
  pull: Pull,
  files: readonly ChangedFile[],
  find: (path: string, before: string, after: string) => string[],
): Promise<string[]> {
  const found: string[] = [];
  for (const { filename, status } of files) {
    // Added and removed manifests are refused as a change of structure anyway.
    if (status !== "modified" || !MANIFEST.test(filename)) continue;
    const before = (await api.file(filename, pull.base.sha)) ?? "";
    const after = (await api.file(filename, pull.head.sha)) ?? "";
    found.push(...find(filename, before, after).map((name) => `${name} (${filename})`));
  }
  return found;
}

/** The same standard as for overruling the AI review: only admins and maintainers approve. */
async function approvedBy(pull: Pull): Promise<string | null> {
  const home = pull.head.repo?.full_name;
  if (!home || !pull.labels.some((label) => label.name === APPROVAL_LABEL)) return null;
  const events = await api.all<LabelEvent>(`issues/${pull.number}/events`);
  const pushes = await api.get<Push[]>(
    `/repos/${home}/activity?ref=${encodeURIComponent(pull.head.ref)}&per_page=${ACTIVITY_PAGE}`,
  );
  const login = approver(events, pushes, pull.head.sha);
  if (!login) return null;
  const { role_name } = await api.get<{ role_name: string }>(`collaborators/${login}/permission`);
  return role_name === "admin" || role_name === "maintain" ? login : null;
}

async function candidate(
  pull: Pull,
  statuses: readonly Status[],
  red: boolean,
): Promise<Candidate> {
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
  const seen = {
    checks: new Map(runs.map((run) => [run.name, run.conclusion])),
    statuses: new Map(statuses.map((status) => [status.context, status.state])),
  };
  const counted = writer
    ? proven(
        seen,
        await api.get<PostedStatus[]>(`commits/${pull.head.sha}/statuses?per_page=100`),
        writer,
      )
    : seen;
  return {
    base: pull.base.ref,
    sameRepository: pull.head.repo?.full_name === repo,
    branch: pull.head.ref,
    author: pull.user.login,
    draft: pull.draft,
    title: pull.title,
    labels: pull.labels.map((label) => label.name),
    files: changed,
    newDependencies: await inManifests(pull, changed, newLibraries),
    majorUpdates: await inManifests(pull, changed, majorUpdates),
    changedScripts: await inManifests(pull, changed, changedScripts),
    newOrApprovedSpecs: await newOrApprovedSpecs(
      changed,
      // The base branch as it is now: a spec may have been approved since the last push.
      (path) => api.file(path, pull.base.ref),
      (path) => api.file(path, pull.head.sha),
    ),
    ...counted,
    changesRequested: changesRequested(reviews),
    devIsRed: red,
    approvedBy: await approvedBy(pull),
    switchedOff,
  };
}

/** Writes the status only when it says something new: GitHub keeps every one. */
async function tellQueue(pull: Pull, statuses: readonly Status[], judged: Candidate) {
  const next = queueStatus(judged);
  const now = statuses.find((status) => status.context === RULES_STATUS);
  const said = now?.state === next.state && now.description === next.description;
  // The App writes every time: its status may still be missing although ours says the same.
  forTheApp.push({ ...next, sha: pull.head.sha, context: RULES_STATUS });
  // Without the queue the job may only read statuses: the App's job is the one that writes.
  if (said || !queued) return;
  await api.send("POST", `statuses/${pull.head.sha}`, {
    ...next,
    context: RULES_STATUS,
    target_url: process.env.RUN_URL,
  });
}

/** Squashes and starts what a merge by Actions does not. `false` when GitHub refuses. */
async function merge(pull: Pull): Promise<boolean> {
  try {
    // The sha makes GitHub refuse if someone pushed in the meantime.
    await api.send("PUT", `pulls/${pull.number}/merge`, {
      merge_method: "squash",
      sha: pull.head.sha,
      commit_title: `${pull.title} (#${pull.number})`,
    });
  } catch (error) {
    // Without a refusal the merge may have happened: stop, the next run sees what is true.
    if (!refusedByGitHub((error as Error).message)) throw error;
    // For example a change of a workflow, which the workflow token may not merge.
    console.log(`::warning::#${pull.number} was not merged: ${(error as Error).message}`);
    return false;
  }
  console.log(`#${pull.number}: merged`);
  await startAfterMerge(api, pull.number);
  return true;
}

/** A label may have changed since the run started: read them again right before merging. */
async function stillAllowed(pull: Pull, judged: Candidate): Promise<boolean> {
  const { labels } = await api.get<Pull>(`pulls/${pull.number}`);
  const now = labels.map((label) => label.name);
  return refusals(withLabels(judged, now)).length === 0;
}

/**
 * The branch rules refuse a merge until the App has written "merge-rules", which happens after this
 * job: then the workflow runs once more. Not again when the App has already said so.
 */
async function waitsForTheApp(pull: Pull): Promise<boolean> {
  if (!writer) return false;
  const posted = await api.get<PostedStatus[]>(`commits/${pull.head.sha}/statuses?per_page=100`);
  const rules = posted.find(
    (status) => status.context === RULES_STATUS && status.creator?.login === writer,
  );
  if (rules?.state === "success") return false;
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, "again=true\n");
  return true;
}

const red = await devIsRed();
for (const pull of await api.all<Pull>("pulls?state=open&base=dev")) {
  const statuses = await statusesOf(pull.head.sha);
  const judged = await candidate(pull, statuses, red);
  const reasons = refusals(judged);
  console.log(`#${pull.number}: ${reasons.join("; ") || "may merge"}`);
  // Without the queue the status is only needed where the branch rules ask for it.
  if (queued || writer) await tellQueue(pull, statuses, judged);
  if (queued || reasons.length || (await waitsForTheApp(pull))) continue;
  if ((await stillAllowed(pull, judged)) && (await merge(pull))) break;
}
await handOver(...forTheApp);
