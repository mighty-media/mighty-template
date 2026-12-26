import { describe, expect, test } from "bun:test";
import { onIssue, onPull, onRelease, type PullEvent, referencedIssues } from "../lib/stage.ts";
import { COLUMNS, columnOf, LABELS } from "../lib/stages.ts";

describe("stages", () => {
  test("every column has a label except done, and the labels are unique", () => {
    expect(COLUMNS).toHaveLength(8);
    expect(new Set(LABELS.map((label) => label.name)).size).toBe(LABELS.length);
    expect(LABELS.every((label) => /^[0-9a-f]{6}$/.test(label.color))).toBe(true);
  });

  test("an issue stands where its furthest status label says", () => {
    expect(columnOf([], true)).toBe("Backlog");
    expect(columnOf(["status: design", "status: ready"], true)).toBe("Ready");
    expect(columnOf(["status: ready"], false)).toBe("Done");
  });
});

describe("stage rules", () => {
  test("finds the issues a pull request names", () => {
    const body = "Issue: #3\nCloses #4, refs #5 and see #6\nSpec: `specs/0007-sync.md`";
    expect(referencedIssues(body, ["specs/0008-search.md", "specs/0000-template.md"])).toEqual([
      3, 4, 5, 7, 8,
    ]);
  });

  test("new issues start in the backlog", () => {
    expect(onIssue({ action: "opened", number: 1, labels: [] })).toEqual([
      { issue: 1, column: "Backlog" },
    ]);
    expect(onIssue({ action: "reopened", number: 1, labels: ["status: ready"] })).toEqual([]);
  });

  test("an approved design moves on to the specification", () => {
    const labels = ["status: design", "design: approved"];
    const added = "design: approved";
    expect(onIssue({ action: "labeled", number: 2, labels, added })).toEqual([
      { issue: 2, column: "Spec" },
    ]);
    const later = { action: "labeled", number: 2, labels: ["status: ready", added], added };
    expect(onIssue(later)).toEqual([]);
  });

  test("the status label added last replaces the older one", () => {
    const labels = ["status: review", "status: backlog", "bug"];
    const added = "status: backlog";
    expect(onIssue({ action: "labeled", number: 3, labels, added })).toEqual([
      { issue: 3, column: "Backlog" },
    ]);
    expect(onIssue({ action: "labeled", number: 3, labels, added: "bug" })).toEqual([]);
    expect(onIssue({ action: "closed", number: 3, labels })).toEqual([]);
  });

  const pull = (event: Partial<PullEvent>): PullEvent => ({
    action: "opened",
    draft: false,
    merged: false,
    body: "Issue: #9",
    files: ["apps/app/src/routes/index.tsx"],
    approved: () => false,
    ...event,
  });

  test("an open pull request puts its issue in progress or in review", () => {
    expect(onPull(pull({ draft: true }))).toEqual([{ issue: 9, column: "In progress" }]);
    expect(onPull(pull({ action: "ready_for_review" }))).toEqual([
      { issue: 9, column: "In review" },
    ]);
    expect(onPull(pull({ files: ["specs/0009-x.md"] }))).toEqual([{ issue: 9, column: "Spec" }]);
    expect(onPull(pull({ action: "edited" }))).toEqual([]);
  });

  test("merged work waits on dev, a merged and approved spec is ready to build", () => {
    const closed = { action: "closed", merged: true };
    expect(onPull(pull(closed))).toEqual([{ issue: 9, column: "On dev", reopen: true }]);
    const spec = { ...closed, files: ["specs/0009-x.md"] };
    expect(onPull(pull({ ...spec, approved: () => true }))).toEqual([
      { issue: 9, column: "Ready" },
    ]);
    expect(onPull(pull(spec))).toEqual([{ issue: 9, column: "Spec" }]);
    expect(onPull(pull({ action: "closed" }))).toEqual([{ issue: 9, column: "Ready" }]);
    expect(onPull(pull({ action: "closed", files: ["specs/0009-x.md"] }))).toEqual([]);
  });

  test("a release closes what was waiting on dev", () => {
    const issues = [
      { number: 1, labels: ["status: on dev"] },
      { number: 2, labels: ["status: ready"] },
    ];
    expect(onRelease(issues, "0123456789")).toEqual([
      { issue: 1, close: "Released to production with 0123456." },
    ]);
  });
});
