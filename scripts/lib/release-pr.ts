/**
 * Opens or updates the pull request that releases `dev` into `main`, once the next version is
 * complete and the live tests passed on the tip of `dev` (specs/0145). A person approves and merges
 * it; nothing else reaches production.
 */
import { type ChangedFile, worthALook } from "./automerge.ts";
import type { GitHub } from "./github.ts";
import type { Issue } from "./issues.ts";
import {
  allMilestones,
  isScope,
  lastRelease,
  nextVersion,
  type PlannedIssue,
} from "./milestones.ts";
import { exists, notesFor } from "./release.ts";

const TITLE = "chore: release dev into main";
/** GitHub refuses descriptions over 65,536 characters. */
const MAX_PREVIEW = 30_000;

export function releaseBody(
  subjects: readonly string[],
  sha: string,
  careful: readonly string[] = [],
  preview = "",
  unplaced: readonly number[] = [],
): string {
  const list = subjects.map((subject) => `- ${subject}`).join("\n");
  const look = careful.length
    ? `\n\nRules, checks, tests or migrations changed, please look closely:\n\n${careful.map((file) => `- \`${file}\``).join("\n")}`
    : "";
  const open = unplaced.length
    ? `\n\nOpen issues without a milestone, in case one belongs into this release: ${unplaced.map((n) => `#${n}`).join(", ")}`
    : "";
  const body = `Changes since the last release:\n\n${list}${look}${open}\n\nThe live tests passed on ${sha.slice(0, 7)}. Merge with a merge commit.`;
  return preview ? `${body}\n\n---\n\n${preview}` : body;
}

/** What merging publishes, so that a person reads it before users do. */
export async function releasePreview(github: GitHub, version: string): Promise<string> {
  if (await exists(github, `v${version}`)) {
    return `Version ${version} is already released, so merging this releases nothing new.`;
  }
  const { notes } = await notesFor(github, version);
  const text =
    notes.length > MAX_PREVIEW
      ? `${notes.slice(0, MAX_PREVIEW)}\n\n… shortened here, the release gets all of it.`
      : notes;
  return `Merging releases version ${version} with these notes (change the milestone description to change the text):\n\n${text}`;
}

/** The version to release from `sha`, or `null` while it is not complete or `dev` moved on. */
export async function releasable(github: GitHub, sha: string): Promise<string | null> {
  const tip = await github.get<{ object: { sha: string } }>("git/ref/heads/dev");
  if (tip.object.sha !== sha) return null;
  const next = nextVersion(await allMilestones(github), await lastRelease(github));
  return next && next.open_issues === 0 ? next.title : null;
}

const unplacedIssues = async (github: GitHub): Promise<number[]> =>
  (await github.all<Issue & PlannedIssue>("issues?state=open&milestone=none"))
    .filter(isScope)
    .map((issue) => issue.number);

/** The number of the release pull request, or `null` when there is nothing to release. */
export async function openRelease(
  github: GitHub,
  owner: string,
  sha: string,
): Promise<number | null> {
  const version = await releasable(github, sha);
  if (!version) return null;
  const compare = await github.get<{
    commits: { commit: { message: string } }[];
    files?: { filename: string; status: string; previous_filename?: string }[];
  }>("compare/main...dev");
  const subjects = compare.commits
    .map((entry) => entry.commit.message.split("\n")[0] ?? "")
    .filter((subject) => !subject.startsWith("Merge "));
  if (subjects.length === 0) return null;
  const files = (compare.files ?? []).map(
    (file): ChangedFile => ({
      filename: file.filename,
      status: file.status,
      previousFilename: file.previous_filename,
    }),
  );
  const preview = await releasePreview(github, version);
  const unplaced = await unplacedIssues(github);
  const body = releaseBody(subjects, sha, worthALook(files), preview, unplaced);
  const [open] = await github.get<{ number: number }[]>(
    `pulls?state=open&base=main&head=${owner}:dev`,
  );
  if (open) {
    // Also the title: one opened by hand carries the subject of a commit and hides that it releases.
    await github.send("PATCH", `pulls/${open.number}`, { title: TITLE, body });
    return open.number;
  }
  const created = await github.send<{ number: number }>("POST", "pulls", {
    title: TITLE,
    head: "dev",
    base: "main",
    body,
  });
  return created.number;
}

/**
 * Starts a workflow, which opening a pull request from a workflow does not do. Until a release has
 * brought the workflow to the default branch, GitHub does not know it and answers 404: then there
 * is nothing to start, and that is not a failure.
 */
async function dispatch(github: GitHub, workflow: string, body: object): Promise<boolean> {
  try {
    await github.send("POST", `actions/workflows/${workflow}/dispatches`, body);
    return true;
  } catch (error) {
    if (!(error as Error).message.includes("HTTP 404")) throw error;
    return false;
  }
}

/** Starts the AI review of the release. */
export async function startReview(github: GitHub, number: number): Promise<boolean> {
  // The reviewer keys are only given to runs of the default branch.
  const { default_branch } = await github.get<{ default_branch: string }>("");
  return dispatch(github, "review.yml", { ref: default_branch, inputs: { pr: String(number) } });
}

const READY = "release-ready.yml";

/** Starts the check `release ready` for the tip of `dev`, the head of the release pull request. */
export const startReadiness = (github: GitHub): Promise<boolean> =>
  dispatch(github, READY, { ref: "dev" });

/**
 * Runs `release ready` again for the open release pull request, after its milestone changed. Only a
 * commit that already had the check: a newer one first has to pass the live tests.
 */
export async function recheckReadiness(github: GitHub, owner: string): Promise<boolean> {
  const [open] = await github.get<{ head: { sha: string } }[]>(
    `pulls?state=open&base=main&head=${owner}:dev`,
  );
  if (!open) return false;
  const runs = await github
    .get<{ workflow_runs: { id: number; status: string }[] }>(
      `actions/workflows/${READY}/runs?head_sha=${open.head.sha}`,
    )
    .catch(() => ({ workflow_runs: [] }));
  // A run that is still going reads the milestone as it is now.
  const last = runs.workflow_runs[0];
  if (last?.status !== "completed") return false;
  await github.send("POST", `actions/runs/${last.id}/rerun`, {});
  return true;
}
