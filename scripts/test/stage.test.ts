import { describe, expect, test } from "bun:test";
import {
  applies,
  completedIssues,
  onIssue,
  onPull,
  onRelease,
  type PullEvent,
  referencedIssues,
} from "../lib/stage.ts";
import { COLUMNS, columnOf, HIDDEN_LABELS, LABELS } from "../lib/stages.ts";

describe("stages", () => {
  test("every column has a label except done, and the labels are unique", () => {
    expect(COLUMNS).toHaveLength(9);
    expect(COLUMNS.indexOf("Spec")).toBeLessThan(COLUMNS.indexOf("Design"));
    expect(COLUMNS.indexOf("Design")).toBeLessThan(COLUMNS.indexOf("Architecture"));
    expect(new Set(LABELS.map((label) => label.name)).size).toBe(LABELS.length);
    expect(LABELS.every((label) => /^[0-9a-f]{6}$/.test(label.color))).toBe(true);
    expect(HIDDEN_LABELS.every((name) => LABELS.some((label) => label.name === name))).toBe(true);
  });

  test("an issue stands where its furthest status label says", () => {
    expect(columnOf([], true)).toBe("Backlog");
    expect(columnOf(["status: design", "status: ready"], true)).toBe("Ready");
    expect(columnOf(["status: ready"], false)).toBe("Done");
    expect(columnOf(["status: on dev"], false)).toBe("On dev");
  });
});

describe("stage rules", () => {
  test("finds the issues a pull request names, and which of them it completes", () => {
    const body = "Issue: #3\nCloses #4, refs #5 and see #6\nSpec: `specs/0007-sync.md`";
    expect(referencedIssues(body, ["specs/0008-search.md", "specs/0000-template.md"])).toEqual([
      3, 4, 5, 7, 8,
    ]);
    expect(completedIssues(body)).toEqual([3, 4, 7]);
    expect(completedIssues("Refs #3\nIssue: #3, fixes #4")).toEqual([4]);
  });

  test("new issues start in the backlog", () => {
    expect(onIssue({ action: "opened", number: 1, labels: [] })).toEqual([
      { issue: 1, column: "Backlog" },
    ]);
    expect(onIssue({ action: "reopened", number: 1, labels: ["status: ready"] })).toEqual([]);
    expect(onIssue({ action: "reopened", number: 1, labels: ["status: on dev"] })).toEqual([
      { issue: 1, column: "Ready" },
    ]);
  });

  test("an approved design moves on to the architecture", () => {
    const labels = ["status: design", "design: approved"];
    const added = "design: approved";
    expect(onIssue({ action: "labeled", number: 2, labels, added })).toEqual([
      { issue: 2, column: "Architecture" },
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

  test("work that GitHub closes on merge waits on dev too", () => {
    const closed = (labels: string[], reason = "completed") =>
      onIssue({ action: "closed", number: 4, labels, reason });
    const onDev = [{ issue: 4, column: "On dev" as const, close: true as const }];
    expect(closed(["status: review"])).toEqual(onDev);
    expect(closed(["status: in progress"])).toEqual(onDev);
    expect(closed(["status: backlog"])).toEqual([]);
    expect(closed(["status: review"], "not_planned")).toEqual([]);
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
    expect(onPull(pull({ files: ["specs/0009-x.md"] }))).toEqual([
      { issue: 9, column: "Spec", forward: true },
    ]);
    expect(onPull(pull({ action: "edited" }))).toEqual([]);
  });

  test("merged work closes its issue and waits on dev; a part of it keeps it open", () => {
    const closed = { action: "closed", merged: true };
    expect(onPull(pull(closed))).toEqual([{ issue: 9, column: "On dev", close: true }]);
    expect(onPull(pull({ ...closed, body: "Refs #9" }))).toEqual([
      { issue: 9, column: "In progress" },
    ]);
    const spec = { ...closed, files: ["specs/0009-x.md"] };
    expect(onPull(pull({ ...spec, approved: () => true }))).toEqual([
      { issue: 9, column: "Ready", forward: true },
    ]);
    expect(onPull(pull(spec))).toEqual([{ issue: 9, column: "Spec", forward: true }]);
    expect(onPull(pull({ action: "closed" }))).toEqual([{ issue: 9, column: "Ready" }]);
    expect(onPull(pull({ action: "closed", files: ["specs/0009-x.md"] }))).toEqual([]);
  });

  test("a closed issue only changes when completed, and a spec never moves work back", () => {
    const open = { labels: ["status: review"], open: true };
    const done = { labels: [], open: false };
    expect(applies({ issue: 1, column: "Ready" }, done)).toBe(false);
    expect(applies({ issue: 1, column: "On dev", close: true }, done)).toBe(true);
    expect(applies({ issue: 1, column: "Spec", forward: true }, open)).toBe(false);
    expect(applies({ issue: 1, column: "In review", forward: true }, open)).toBe(true);
    expect(applies({ issue: 1, column: "Spec" }, open)).toBe(true);
  });

  test("a release finishes what was waiting on dev", () => {
    const issues = [
      { number: 1, labels: ["status: on dev"], notPlanned: false },
      { number: 2, labels: ["status: ready"], notPlanned: false },
      { number: 3, labels: ["status: on dev"], notPlanned: true },
    ];
    expect(onRelease(issues, "0123456789")).toEqual([
      { issue: 1, column: "Done", close: "Released to production with 0123456." },
    ]);
  });
});
