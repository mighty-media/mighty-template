/**
 * Opens or updates the pull request that releases `dev` into `main` once the live tests pass. A
 * person approves and merges it; nothing else reaches production.
 */
import { type ChangedFile, worthALook } from "./automerge.ts";
import type { GitHub } from "./github.ts";
import { exists, notesFor } from "./release.ts";

const TITLE = "chore: release dev into main";
/** GitHub refuses descriptions over 65,536 characters. */
const MAX_PREVIEW = 30_000;

export function releaseBody(
  subjects: readonly string[],
  sha: string,
  careful: readonly string[] = [],
  preview = "",
): string {
  const list = subjects.map((subject) => `- ${subject}`).join("\n");
  const look = careful.length
    ? `\n\nRules, checks, tests or migrations changed, please look closely:\n\n${careful.map((file) => `- \`${file}\``).join("\n")}`
    : "";
  const body = `Changes since the last release:\n\n${list}${look}\n\nThe live tests passed on ${sha.slice(0, 7)}. Merge with a merge commit.`;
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

/** The number of the release pull request, or `null` when there is nothing to release. */
export async function openRelease(
  github: GitHub,
  owner: string,
  sha: string,
  version: string,
): Promise<number | null> {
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
  const body = releaseBody(subjects, sha, worthALook(files), preview);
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
 * Starts the AI review of the release, which opening a pull request from a workflow does not do.
 * Until the first release has brought the review to the default branch, GitHub does not know it
 * and answers 404: then there is nothing to start, and that is not a failure.
 */
export async function startReview(github: GitHub, number: number): Promise<boolean> {
  // The reviewer keys are only given to runs of the default branch.
  const { default_branch } = await github.get<{ default_branch: string }>("");
  try {
    await github.send("POST", "actions/workflows/review.yml/dispatches", {
      ref: default_branch,
      inputs: { pr: String(number) },
    });
    return true;
  } catch (error) {
    if (!(error as Error).message.includes("HTTP 404")) throw error;
    return false;
  }
}
