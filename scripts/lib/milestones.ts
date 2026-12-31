/**
 * The fixed rules of the milestones (specs/0145). A milestone is one release, named `x.y.z`, with
 * one goal; `Later` holds what is not planned. Which milestone serves a new issue is decided by
 * `triage.ts`. Here is only what needs no judgement: the next version, whether it is complete, patch
 * milestones, and finished work that has no version.
 */
import type { GitHub } from "./github.ts";
import type { Issue } from "./issues.ts";
import { labelOf } from "./stages.ts";

/** The one milestone that is no release. */
export const LATER = "Later";

export interface Milestone {
  readonly number: number;
  readonly title: string;
  readonly state: "open" | "closed";
  readonly description?: string | null;
  readonly open_issues: number;
  readonly closed_issues: number;
}

export interface PlannedIssue extends Issue {
  readonly closed_at: string | null;
  readonly milestone: Pick<Milestone, "number" | "title" | "state"> | null;
}

export interface Released {
  readonly version: string;
  readonly at: string;
}

export interface Assignment {
  readonly issue: number;
  readonly version: string;
}

export interface Upkeep {
  /** The patch milestone to open, or `null` when it exists. */
  readonly open: string | null;
  readonly assignments: readonly Assignment[];
  /** Numbers of older patch milestones to close, after their issues moved. */
  readonly close: readonly number[];
}

const VERSION = /^\d+\.\d+\.\d+$/;

export const isVersion = (title: string) => VERSION.test(title);

const compare = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });

const isOut = (version: string, released: Released | null) =>
  released !== null && isVersion(version) && compare(version, released.version) <= 0;

/** The open version milestones that are still to be released, the lowest first. */
export function planned<M extends Pick<Milestone, "title" | "state">>(
  milestones: readonly M[],
  released: Released | null,
): M[] {
  return milestones
    .filter((m) => m.state === "open" && isVersion(m.title) && !isOut(m.title, released))
    .sort((a, b) => compare(a.title, b.title));
}

/** The lowest open version that has at least one issue: the one to be released next. */
export const nextVersion = (
  milestones: readonly Milestone[],
  released: Released | null,
): Milestone | null =>
  planned(milestones, released).find((m) => m.open_issues + m.closed_issues > 0) ?? null;

/** The patch version that follows a release. */
export function patchAfter(version: string): string {
  const [major, minor, patch] = version.split(".").map(Number) as [number, number, number];
  return `${major}.${minor}.${patch + 1}`;
}

/** The goal of a patch milestone that is opened by itself. */
export const patchGoal = (version: string): string =>
  `Fixes for ${version.split(".").slice(0, 2).join(".")}: bugs and security gaps, nothing new.`;

/** A patch milestone of a minor version that a newer one has replaced. */
function isOldPatch(title: string, released: Released): boolean {
  const [major, minor, patch] = title.split(".");
  const current = released.version.split(".").slice(0, 2).join(".");
  return patch !== "0" && compare(`${major}.${minor}`, current) < 0;
}

/** Alarms of the live tests, dropped ideas and duplicates are no scope of a release. */
export const isScope = (issue: PlannedIssue) =>
  !issue.pull_request &&
  !issue.labels.some((label) => label.name === "live-failure") &&
  issue.state_reason !== "not_planned" &&
  issue.state_reason !== "duplicate";

/**
 * Where finished work goes. What is in an open version stays there: work of a later minor, merged
 * switched off, is not pulled into a patch.
 */
function forDone(issue: PlannedIssue, next: string, released: Released | null): string | null {
  const onDev = issue.labels.some((label) => label.name === labelOf("On dev"));
  const current = issue.milestone?.title;
  // What a released milestone holds has shipped, unless its label says it still waits.
  if (issue.milestone?.state === "closed" || (current && isOut(current, released))) {
    return onDev ? next : null;
  }
  const waiting = onDev || !released || (issue.closed_at ?? "") > released.at;
  const unplanned = !current || !isVersion(current);
  return waiting && unplanned ? next : null;
}

/** Open work only moves out of a version that is already out. */
function forOpen(
  issue: PlannedIssue,
  patch: string | null,
  released: Released | null,
): string | null {
  const current = issue.milestone?.title;
  if (!current || !isVersion(current)) return null;
  const gone = issue.milestone?.state === "closed" || isOut(current, released);
  const replaced = released !== null && isOldPatch(current, released);
  return gone || replaced ? patch : null;
}

export function planUpkeep(
  issues: readonly PlannedIssue[],
  milestones: readonly Milestone[],
  released: Released | null,
): Upkeep {
  const patch = released ? patchAfter(released.version) : null;
  const exists = milestones.some((m) => m.title === patch);
  const next = (nextVersion(milestones, released) ?? planned(milestones, released)[0])?.title;
  const assignments = issues.filter(isScope).flatMap((issue) => {
    const version =
      issue.state === "closed"
        ? next && forDone(issue, next, released)
        : forOpen(issue, patch, released);
    return version ? [{ issue: issue.number, version }] : [];
  });
  const close = released
    ? milestones
        .filter((m) => m.state === "open" && isVersion(m.title) && isOldPatch(m.title, released))
        .map((m) => m.number)
    : [];
  return { open: exists ? null : patch, assignments, close };
}

interface PublishedRelease {
  readonly tag_name: string;
  readonly draft: boolean;
  readonly published_at: string | null;
}

export async function lastRelease(github: GitHub): Promise<Released | null> {
  const releases = await github.all<PublishedRelease>("releases");
  const published = releases
    .filter((release) => !release.draft && isVersion(release.tag_name.slice(1)))
    .map((release) => ({ version: release.tag_name.slice(1), at: release.published_at ?? "" }))
    .sort((a, b) => compare(b.version, a.version));
  return published[0] ?? null;
}

export const allMilestones = (github: GitHub) => github.all<Milestone>("milestones?state=all");

/** Applies the fixed rules to the repository. Running it again changes nothing. */
export async function keepMilestones(github: GitHub): Promise<Upkeep> {
  const milestones = await allMilestones(github);
  const issues = await github.all<PlannedIssue>("issues?state=all");
  const upkeep = planUpkeep(issues, milestones, await lastRelease(github));
  const numbers = new Map(milestones.map((m) => [m.title, m.number]));
  if (upkeep.open) {
    const body = { title: upkeep.open, description: patchGoal(upkeep.open) };
    numbers.set(upkeep.open, (await github.send<Milestone>("POST", "milestones", body)).number);
  }
  for (const { issue, version } of upkeep.assignments) {
    await github.send("PATCH", `issues/${issue}`, { milestone: numbers.get(version) });
  }
  for (const number of upkeep.close) {
    await github.send("PATCH", `milestones/${number}`, { state: "closed" });
  }
  return upkeep;
}

/** What `tauri.conf.json` and `Cargo.toml` carry. */
export interface AppVersions {
  readonly tauri: string;
  readonly cargo: string;
}

/** Why `dev` cannot be released now; empty when it can. */
export function missingForRelease(next: Milestone | null, app: AppVersions): string[] {
  if (!next) return ["No open version milestone has an issue, so there is nothing to release."];
  const problems =
    next.open_issues > 0 ? [`Milestone ${next.title} still has ${next.open_issues} open.`] : [];
  const files = [
    ["apps/app/src-tauri/tauri.conf.json", app.tauri],
    ["apps/app/src-tauri/Cargo.toml", app.cargo],
  ] as const;
  for (const [file, version] of files) {
    if (version !== next.title) {
      problems.push(`${file} says ${version}: set ${next.title} on dev.`);
    }
  }
  return problems;
}
