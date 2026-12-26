/**
 * Keeps a GitHub project board in step with the issues: the label decides, but when a person moves
 * a card, the label follows. Whatever changed last wins.
 */
import { COLUMNS, type Column, columnOf, isStatusLabel, labelOf } from "./stages.ts";

export interface Card {
  readonly column: string | null;
  /** When the column was set, by a person or by us. */
  readonly movedAt: string | null;
}

export interface Tracked {
  readonly labels: readonly string[];
  readonly open: boolean;
  /** When the current stage was decided: the status label set, or the issue closed. */
  readonly stagedAt: string;
  readonly card: Card | null;
}

export type Step =
  | { readonly kind: "card"; readonly column: Column }
  /** Bring the issue to where a person moved the card. */
  | { readonly kind: "label"; readonly column: Column }
  | { readonly kind: "close" }
  | { readonly kind: "reopen" };

const isColumn = (name: string): name is Column => (COLUMNS as readonly string[]).includes(name);

export function reconcile(issue: Tracked): Step[] {
  const wanted = columnOf(issue.labels, issue.open);
  const { column, movedAt } = issue.card ?? { column: null, movedAt: null };
  if (column === wanted) return [];
  // GitHub's own board workflows put every closed issue into Done. Merged work waits on dev until
  // a release (or somebody removes its label), so that card goes back.
  const waiting = column === "Done" && !issue.open && wanted === "On dev";
  const moved = !waiting && column !== null && movedAt !== null && movedAt > issue.stagedAt;
  if (!moved) return [{ kind: "card", column: wanted }];
  // A column someone added by hand has no label: leave the card alone.
  if (!isColumn(column)) return [];
  if (column === "Done") {
    const done: Step[] = issue.open ? [{ kind: "close" }] : [];
    // Without its status label the issue counts as done, not as waiting for the release.
    return issue.labels.some(isStatusLabel) ? [...done, { kind: "label", column }] : done;
  }
  const relabel: Step[] = labelOf(column) ? [{ kind: "label", column }] : [];
  return issue.open ? relabel : [{ kind: "reopen" }, ...relabel];
}
