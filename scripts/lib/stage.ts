/**
 * Moves issues along the stages when something happens on GitHub, so that nobody has to keep the
 * board up to date by hand. Pure rules; `scripts/board.ts` applies them.
 */
import { type Column, columnOf, isStatusLabel, labelOf } from "./stages.ts";

export interface Move {
  readonly issue: number;
  /** The new stage, or `undefined` to leave the label as it is. */
  readonly column?: Column;
  /** Reopen if GitHub closed it on merge: it is not released yet. */
  readonly reopen?: boolean;
  /** Close as completed, with this comment. */
  readonly close?: string;
}

export interface IssueEvent {
  readonly action: string;
  readonly number: number;
  readonly labels: readonly string[];
  /** The label added by a `labeled` event. */
  readonly added?: string;
}

export interface PullEvent {
  readonly action: string;
  readonly draft: boolean;
  readonly merged: boolean;
  readonly body: string;
  readonly files: readonly string[];
  /** Whether the spec of an issue is approved on the base branch. */
  readonly approved: (issue: number) => boolean;
}

const LINK = /\b(?:close[sd]?|fix(?:es|ed)?|resolve[sd]?|refs?|issue):?\s+#(\d+)\b/gi;
const SPEC_LINE = /^Spec:\s*`?specs\/(\d{4})-[a-z0-9-]+\.md/gim;
const SPEC_FILE = /^specs\/(\d{4})-[a-z0-9-]+\.md$/;

/** The issues a pull request works on, from its description and the specs it changes. */
export function referencedIssues(body: string, files: readonly string[]): number[] {
  const found = [
    ...[...body.matchAll(LINK)].map((match) => match[1]),
    ...[...body.matchAll(SPEC_LINE)].map((match) => match[1]),
    ...files.map((file) => SPEC_FILE.exec(file)?.[1]),
  ];
  return [...new Set(found.map(Number))].filter((issue) => issue > 0);
}

export function onIssue(event: IssueEvent): Move[] {
  const move = (column: Column): Move[] => [{ issue: event.number, column }];
  const statuses = event.labels.filter(isStatusLabel);
  if (event.action === "opened" || event.action === "reopened") {
    return statuses.length === 0 ? move("Backlog") : [];
  }
  if (event.action !== "labeled" || !event.added) return [];
  if (event.added === "design: approved") {
    return columnOf(event.labels, true) === "Design" ? move("Spec") : [];
  }
  // Only one status at a time: the label just added wins.
  if (isStatusLabel(event.added) && statuses.length > 1) {
    const stage = columnOf([event.added], true);
    return labelOf(stage) === event.added ? move(stage) : [];
  }
  return [];
}

const WORKING = new Set(["opened", "reopened", "ready_for_review", "converted_to_draft"]);

export function onPull(event: PullEvent): Move[] {
  const issues = referencedIssues(event.body, event.files);
  // A pull request that only changes specs is the thinking step; anything else builds.
  const spec = event.files.length > 0 && event.files.every((file) => file.startsWith("specs/"));
  return issues.flatMap((issue): Move[] => {
    if (WORKING.has(event.action)) {
      return [{ issue, column: spec ? "Spec" : event.draft ? "In progress" : "In review" }];
    }
    if (event.action !== "closed") return [];
    if (!event.merged) return spec ? [] : [{ issue, column: "Ready" }];
    if (spec) return [{ issue, column: event.approved(issue) ? "Ready" : "Spec" }];
    return [{ issue, column: "On dev", reopen: true }];
  });
}

/** `main` is production: whatever was on dev is released now. */
export function onRelease(
  issues: readonly { number: number; labels: readonly string[] }[],
  sha: string,
): Move[] {
  return issues
    .filter((issue) => issue.labels.includes(labelOf("On dev") as string))
    .map((issue) => ({
      issue: issue.number,
      close: `Released to production with ${sha.slice(0, 7)}.`,
    }));
}
