/**
 * A merge into `main` is a release: a tag `vX.Y.Z` with notes made from the issues of the milestone
 * of the same name, which then closes. Running it again changes nothing.
 */
import type { GitHub } from "./github.ts";
import type { Issue } from "./issues.ts";
import { defuse } from "./roadmap.ts";
import { HIDDEN_LABELS } from "./stages.ts";

interface Milestone {
  readonly number: number;
  readonly title: string;
  readonly open_issues: number;
}

const has = (issue: Issue, names: readonly string[]) =>
  issue.labels.some((label) => names.includes(label.name));

/** Notes for people: what is new or better, and what is fixed. */
export function releaseNotes(issues: readonly Issue[]): string {
  const shown = issues.filter(
    (issue) =>
      !issue.pull_request && issue.state_reason !== "not_planned" && !has(issue, HIDDEN_LABELS),
  );
  const section = (heading: string, list: readonly Issue[]) => {
    const lines = list.map((issue) => `- ${defuse(issue.title)}`);
    return lines.length ? `## ${heading}\n\n${lines.join("\n")}` : "";
  };
  return [
    section(
      "New and better",
      shown.filter((issue) => !has(issue, ["bug"])),
    ),
    section(
      "Fixed",
      shown.filter((issue) => has(issue, ["bug"])),
    ),
  ]
    .filter(Boolean)
    .join("\n\n");
}

export async function exists(github: GitHub, tag: string): Promise<boolean> {
  try {
    await github.get(`releases/tags/${tag}`);
    return true;
  } catch (error) {
    if (!(error as Error).message.includes("HTTP 404")) throw error;
    return false;
  }
}

/** What the release job tells the image job: the version, but only when it is new. */
export function releaseOutput(result: "published" | "exists", version: string): string {
  return result === "published" ? `version=${version}\n` : "";
}

/** Publishes the release of `version` at `sha`, unless it is already out. */
export async function publishRelease(
  github: GitHub,
  version: string,
  sha: string,
): Promise<"published" | "exists"> {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`The version "${version}" is not x.y.z`);
  const tag = `v${version}`;
  if (await exists(github, tag)) return "exists";
  const milestones = await github.all<Milestone>("milestones?state=all");
  const milestone = milestones.find((candidate) => candidate.title === version);
  const issues = milestone
    ? await github.all<Issue>(`issues?milestone=${milestone.number}&state=closed`)
    : [];
  const notes = releaseNotes(issues);
  await github.send("POST", "releases", {
    tag_name: tag,
    target_commitish: sha,
    name: `Version ${version}`,
    ...(notes ? { body: notes } : { generate_release_notes: true }),
  });
  if (milestone && milestone.open_issues === 0) {
    await github.send("PATCH", `milestones/${milestone.number}`, { state: "closed" });
  }
  return "published";
}
