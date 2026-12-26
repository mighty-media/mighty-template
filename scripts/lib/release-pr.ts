/**
 * Opens or updates the pull request that releases `dev` into `main` once the live tests pass. A
 * person approves and merges it; nothing else reaches production.
 */
import type { GitHub } from "./github.ts";

const TITLE = "chore: release dev into main";

export function releaseBody(subjects: readonly string[], sha: string): string {
  const list = subjects.map((subject) => `- ${subject}`).join("\n");
  return `Changes since the last release:\n\n${list}\n\nThe live tests passed on ${sha.slice(0, 7)}. Merge with a merge commit.`;
}

/** The number of the release pull request, or `null` when there is nothing to release. */
export async function openRelease(
  github: GitHub,
  owner: string,
  sha: string,
): Promise<number | null> {
  const compare = await github.get<{ commits: { commit: { message: string } }[] }>(
    "compare/main...dev",
  );
  const subjects = compare.commits
    .map((entry) => entry.commit.message.split("\n")[0] ?? "")
    .filter((subject) => !subject.startsWith("Merge "));
  if (subjects.length === 0) return null;
  const body = releaseBody(subjects, sha);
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
