import { describe, expect, test } from "bun:test";
import { reconcile, type Tracked } from "../lib/board.ts";

const at = (hour: number) => `2026-01-01T${String(hour).padStart(2, "0")}:00:00Z`;

const issue = (over: Partial<Tracked>): Tracked => ({
  labels: ["status: ready"],
  open: true,
  stagedAt: at(10),
  card: { column: "Ready", movedAt: at(10) },
  ...over,
});

describe("reconcile", () => {
  test("adds a missing card where the label says, and leaves a matching one alone", () => {
    expect(reconcile(issue({ card: null }))).toEqual([{ kind: "card", column: "Ready" }]);
    expect(reconcile(issue({}))).toEqual([]);
  });

  test("moves the card when the label changed after it", () => {
    const stale = issue({ card: { column: "Spec", movedAt: at(9) } });
    expect(reconcile(stale)).toEqual([{ kind: "card", column: "Ready" }]);
    expect(reconcile(issue({ card: { column: null, movedAt: null } }))).toEqual([
      { kind: "card", column: "Ready" },
    ]);
  });

  test("moves the label when a person moved the card later", () => {
    const dragged = (column: string) => issue({ card: { column, movedAt: at(11) } });
    expect(reconcile(dragged("In progress"))).toEqual([{ kind: "label", column: "In progress" }]);
    expect(reconcile(dragged("Done"))).toEqual([
      { kind: "close" },
      { kind: "label", column: "Done" },
    ]);
    expect(reconcile(dragged("Blocked"))).toEqual([]);
  });

  test("keeps merged work on dev, even when its card was put into Done", () => {
    const merged = { labels: ["status: on dev"], open: false };
    expect(reconcile(issue({ ...merged, card: null }))).toEqual([
      { kind: "card", column: "On dev" },
    ]);
    // GitHub's own workflow "Item closed" moves it there right after the merge.
    const moved = issue({ ...merged, card: { column: "Done", movedAt: at(11) } });
    expect(reconcile(moved)).toEqual([{ kind: "card", column: "On dev" }]);
    const released = issue({ labels: [], open: false, card: { column: "On dev", movedAt: at(9) } });
    expect(reconcile(released)).toEqual([{ kind: "card", column: "Done" }]);
  });

  test("reopens an issue whose card was dragged out of done", () => {
    const closed = { open: false, card: { column: "Ready", movedAt: at(11) } };
    expect(reconcile(issue(closed))).toEqual([
      { kind: "reopen" },
      { kind: "label", column: "Ready" },
    ]);
    expect(reconcile(issue({ open: false, card: { column: "Done", movedAt: at(11) } }))).toEqual(
      [],
    );
  });
});
