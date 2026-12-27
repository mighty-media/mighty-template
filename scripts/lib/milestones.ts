/**
 * Every issue belongs to a release: its milestone, named `x.y.z`. Nobody has to remember it, the
 * board gives one to every issue that has none and moves finished work into the next release.
 */
import type { GitHub } from "./github.ts";
import type { Issue } from "./issues.ts";
import { columnOf, labelOf } from "./stages.ts";

export interface Milestone {
  readonly number: number;
  readonly title: string;
  readonly state: "open" | "closed";
}

export interface PlannedIssue extends Issue {
  readonly closed_at: string | null;
  readonly milestone: Milestone | null;
}

export interface Released {
  readonly version: string;
  readonly at: string;
}

export interface Assignment {
  readonly issue: number;
  readonly version: string;
}

const VERSION = /^\d+\.\d+\.\d+$/;

const compare = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });

/** The version of the milestone to open when none is planned: the next minor one. */
function followUp(version: string): string {
  const [major, minor] = version.split(".").map(Number);
  return `${major}.${(minor as number) + 1}.0`;
}

/** The open milestones that are still to be released, the next one first. */
function planned(milestones: readonly Milestone[], released: Released | null): string[] {
  const versions = milestones
    .filter((milestone) => milestone.state === "open" && VERSION.test(milestone.title))
    .map((milestone) => milestone.title)
    .filter((title) => !released || compare(title, released.version) > 0)
    .sort(compare);
  return versions.length > 0 ? versions : [followUp(released?.version ?? "0.0.0")];
}

/** The milestone `issue` should move to, or `null` when it is where it belongs. */
function target(
  issue: PlannedIssue,
  versions: readonly string[],
  released: Released | null,
): string | null {
  const labels = issue.labels.map((label) => label.name);
  // Alarms of the live tests and dropped ideas are no scope of a release.
  if (issue.pull_request || labels.includes("live-failure")) return null;
  if (issue.state_reason === "not_planned" || issue.milestone?.state === "closed") return null;

  const next = versions[0] as string;
  const current = issue.milestone?.title;

  if (issue.state === "closed") {
    const waiting =
      labels.includes(labelOf("On dev") as string) ||
      !released ||
      (issue.closed_at ?? "") > released.at;
    // Finished work ships with the next release, whenever it was planned.
    const later = !current || (VERSION.test(current) && compare(current, next) > 0);
    return waiting && later ? next : null;
  }

  if (current) {
    // An open issue of a version that is already out moves on.
    const out = released && VERSION.test(current) && compare(current, released.version) <= 0;
    return out ? next : null;
  }
  const idea = columnOf(labels, true) === "Backlog" && !labels.includes("bug");
  // An idea nobody works on must not hold up the next release.
  return idea ? (versions.at(-1) as string) : next;
}

export function planMilestones(
  issues: readonly PlannedIssue[],
  milestones: readonly Milestone[],
  released: Released | null,
): Assignment[] {
  const versions = planned(milestones, released);
  return issues.flatMap((issue) => {
    const version = target(issue, versions, released);
    return version ? [{ issue: issue.number, version }] : [];
  });
}

interface PublishedRelease {
  readonly tag_name: string;
  readonly draft: boolean;
  readonly published_at: string | null;
}

async function lastRelease(github: GitHub): Promise<Released | null> {
  const releases = await github.all<PublishedRelease>("releases");
  const published = releases
    .filter((release) => !release.draft && VERSION.test(release.tag_name.slice(1)))
    .map((release) => ({ version: release.tag_name.slice(1), at: release.published_at ?? "" }))
    .sort((a, b) => compare(b.version, a.version));
  return published[0] ?? null;
}

/** Brings every issue of the repository to its milestone. Running it again changes nothing. */
export async function assignMilestones(github: GitHub): Promise<Assignment[]> {
  const milestones = await github.all<Milestone>("milestones?state=all");
  const issues = await github.all<PlannedIssue>("issues?state=all");
  const assignments = planMilestones(issues, milestones, await lastRelease(github));
  const numbers = new Map(milestones.map((milestone) => [milestone.title, milestone.number]));
  for (const { issue, version } of assignments) {
    let number = numbers.get(version);
    if (number === undefined) {
      ({ number } = await github.send<Milestone>("POST", "milestones", { title: version }));
      numbers.set(version, number);
    }
    await github.send("PATCH", `issues/${issue}`, { milestone: number });
  }
  return assignments;
}
