/**
 * Moves issues along the stages when something happens on GitHub, so that nobody has to keep the
 * board up to date by hand. Pure rules; `scripts/board.ts` applies them.
 */
import { type Column, columnOf, isEarlier, isStatusLabel, labelOf } from "./stages.ts";

export interface Move {
  readonly issue: number;
  /** The new stage, or `undefined` to leave the label as it is. */
  readonly column?: Column;
  /** Only move the issue forward, never back to an earlier stage. */
  readonly forward?: boolean;
  /** Close as completed; a text is added as a comment. */
  readonly close?: string | true;
}

export interface IssueEvent {
  readonly action: string;
  readonly number: number;
  readonly labels: readonly string[];
  /** The label added by a `labeled` event. */
  readonly added?: string;
  /** Why a closed issue was closed. */
  readonly reason?: string | null;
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

const LINK = /\b(close[sd]?|fix(?:es|ed)?|resolve[sd]?|refs?|issue):?\s+#(\d+)\b/gi;
const SPEC_LINE = /^Spec:\s*`?specs\/(\d{4})-[a-z0-9-]+\.md/gim;
const SPEC_FILE = /^specs\/(\d{4})-[a-z0-9-]+\.md$/;

const links = (body: string) =>
  [...body.matchAll(LINK)].map(([, word, number]) => ({
    refersOnly: word?.toLowerCase().startsWith("ref") ?? false,
    issue: Number(number),
  }));

const specIssues = (body: string) => [...body.matchAll(SPEC_LINE)].map((match) => Number(match[1]));

const unique = (issues: readonly number[]) => [...new Set(issues)].filter((issue) => issue > 0);

/** The issues a pull request works on, from its description and the specs it changes. */
export function referencedIssues(body: string, files: readonly string[]): number[] {
  return unique([
    ...links(body).map((link) => link.issue),
    ...specIssues(body),
    ...files.map((file) => Number(SPEC_FILE.exec(file)?.[1] ?? 0)),
  ]);
}

/**
 * The issues a merged pull request completes: named with `Issue:`, a closing word or its `Spec:`
 * line. `Refs #12` says that it does only a part, so that issue stays open.
 */
export function completedIssues(body: string): number[] {
  const partly = new Set(links(body).flatMap((link) => (link.refersOnly ? [link.issue] : [])));
  const named = links(body).flatMap((link) => (link.refersOnly ? [] : [link.issue]));
  return unique([...named, ...specIssues(body)]).filter((issue) => !partly.has(issue));
}

export function onIssue(event: IssueEvent): Move[] {
  const move = (column: Column): Move[] => [{ issue: event.number, column }];
  const statuses = event.labels.filter(isStatusLabel);
  // Reopened after its merge: something is not right, so it waits to be built again.
  if (event.action === "reopened" && event.labels.includes(labelOf("On dev") as string)) {
    return move("Ready");
  }
  if (event.action === "opened" || event.action === "reopened") {
    return statuses.length === 0 ? move("Backlog") : [];
  }
  // With dev as the default branch, GitHub itself closes what a pull request names with "Closes".
  // Closed while being built means merged: it waits on dev like the work this pipeline closes.
  if (event.action === "closed") {
    const stage = columnOf(event.labels, true);
    const built = stage === "In progress" || stage === "In review";
    return built && event.reason === "completed"
      ? [{ issue: event.number, column: "On dev", close: true }]
      : [];
  }
  if (event.action !== "labeled" || !event.added) return [];
  if (event.added === "design: approved") {
    return columnOf(event.labels, true) === "Design" ? move("Architecture") : [];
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
  const completed = new Set(completedIssues(event.body));
  // A pull request that only changes specs is the thinking step; anything else builds.
  const spec = event.files.length > 0 && event.files.every((file) => file.startsWith("specs/"));
  return issues.flatMap((issue): Move[] => {
    if (WORKING.has(event.action)) {
      if (spec) return [{ issue, column: "Spec", forward: true }];
      return [{ issue, column: event.draft ? "In progress" : "In review" }];
    }
    if (event.action !== "closed") return [];
    if (!event.merged) return spec ? [] : [{ issue, column: "Ready" }];
    if (spec) return [{ issue, column: event.approved(issue) ? "Ready" : "Spec", forward: true }];
    if (!completed.has(issue)) return [{ issue, column: "In progress" }];
    return [{ issue, column: "On dev", close: true }];
  });
}

/** Whether a move still fits an issue: a closed one only changes when it is completed. */
export function applies(move: Move, issue: { labels: readonly string[]; open: boolean }): boolean {
  if (!issue.open && !move.close) return false;
  if (!move.forward || !move.column) return true;
  return !isEarlier(move.column, columnOf(issue.labels, issue.open));
}

/** `main` is production: whatever was waiting on dev is released now. */
export function onRelease(
  issues: readonly { number: number; labels: readonly string[]; notPlanned: boolean }[],
  sha: string,
): Move[] {
  return issues
    .filter((issue) => !issue.notPlanned && issue.labels.includes(labelOf("On dev") as string))
    .map((issue) => ({
      issue: issue.number,
      column: "Done" as const,
      close: `Released to production with ${sha.slice(0, 7)}.`,
    }));
}
