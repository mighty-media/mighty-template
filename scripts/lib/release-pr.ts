/**
 * Opens or updates the pull request that releases `dev` into `main` once the live tests pass. A
 * person approves and merges it; nothing else reaches production.
 */
import { type ChangedFile, worthALook } from "./automerge.ts";
import type { GitHub } from "./github.ts";

const TITLE = "chore: release dev into main";

export function releaseBody(
  subjects: readonly string[],
  sha: string,
  careful: readonly string[] = [],
): string {
  const list = subjects.map((subject) => `- ${subject}`).join("\n");
  const look = careful.length
    ? `\n\nRules, checks, tests or migrations changed, please look closely:\n\n${careful.map((file) => `- \`${file}\``).join("\n")}`
    : "";
  return `Changes since the last release:\n\n${list}${look}\n\nThe live tests passed on ${sha.slice(0, 7)}. Merge with a merge commit.`;
}

/** The number of the release pull request, or `null` when there is nothing to release. */
export async function openRelease(
  github: GitHub,
  owner: string,
  sha: string,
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
  const body = releaseBody(subjects, sha, worthALook(files));
  const [open] = await github.get<{ number: number }[]>(
    `pulls?state=open&base=main&head=${owner}:dev`,
  );
  if (open) {
    await github.send("PATCH", `pulls/${open.number}`, { body });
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
