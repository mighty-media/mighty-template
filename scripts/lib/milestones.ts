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

/** Alarms of the live tests, dropped ideas and duplicates are no scope of a release. */
const isScope = (issue: PlannedIssue) =>
  !issue.pull_request &&
  !issue.labels.some((label) => label.name === "live-failure") &&
  issue.state_reason !== "not_planned" &&
  issue.state_reason !== "duplicate";

const isOut = (version: string, released: Released | null) =>
  released !== null && VERSION.test(version) && compare(version, released.version) <= 0;

/** Where finished work goes: with the next release, whenever it was planned. */
function forDone(issue: PlannedIssue, next: string, released: Released | null): string | null {
  const onDev = issue.labels.some((label) => label.name === labelOf("On dev"));
  const current = issue.milestone?.title;
  // What a released milestone holds has shipped, unless its label says it still waits.
  if (issue.milestone?.state === "closed" || (current && isOut(current, released))) {
    return onDev ? next : null;
  }
  const waiting = onDev || !released || (issue.closed_at ?? "") > released.at;
  const later = !current || (VERSION.test(current) && compare(current, next) > 0);
  return waiting && later ? next : null;
}

/** Where open work goes. What a person planned stays, unless that version is already out. */
function forOpen(
  issue: PlannedIssue,
  versions: readonly string[],
  released: Released | null,
): string | null {
  const next = versions[0] as string;
  const current = issue.milestone?.title;
  if (current) {
    return issue.milestone?.state === "closed" || isOut(current, released) ? next : null;
  }
  const labels = issue.labels.map((label) => label.name);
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
    if (!isScope(issue)) return [];
    const version =
      issue.state === "closed"
        ? forDone(issue, versions[0] as string, released)
        : forOpen(issue, versions, released);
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
