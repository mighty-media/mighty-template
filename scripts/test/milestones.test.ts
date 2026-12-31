import { describe, expect, test } from "bun:test";
import { github, type Run } from "../lib/github.ts";
import {
  keepMilestones,
  type Milestone,
  missingForRelease,
  nextVersion,
  type PlannedIssue,
  patchGoal,
  planUpkeep,
} from "../lib/milestones.ts";

const released = { version: "0.2.0", at: "2026-01-10T00:00:00Z" };

const milestone = (title: string, change: Partial<Milestone> = {}): Milestone => ({
  number: Number(title.split(".").join("")) || 99,
  title,
  state: "open",
  open_issues: 1,
  closed_issues: 0,
  ...change,
});

const done = milestone("0.2.0", { state: "closed" });
const patch = milestone("0.2.1", { open_issues: 0 });
const minor = milestone("0.3.0");
const later = milestone("Later");
const all = [done, minor, patch, later];

function issue(
  number: number,
  change: Partial<PlannedIssue> & { is?: string[] } = {},
): PlannedIssue {
  const { is = [], ...rest } = change;
  return {
    number,
    state: "open",
    state_reason: null,
    title: "t",
    body: null,
    html_url: "",
    closed_at: null,
    milestone: null,
    labels: is.map((name) => ({ name })),
    ...rest,
  };
}

const closed = (at: string) =>
  ({ state: "closed", state_reason: "completed", closed_at: at }) as const;

const versionOf = (given: PlannedIssue, milestones = all) =>
  planUpkeep([given], milestones, released).assignments[0]?.version ?? null;

describe("next version", () => {
  test("is the lowest open version with an issue", () => {
    expect(nextVersion(all, released)?.title).toBe("0.3.0");
    const fixed = milestone("0.2.1", { open_issues: 0, closed_issues: 2 });
    expect(nextVersion([minor, fixed, later], released)?.title).toBe("0.2.1");
    expect(nextVersion([done, later], released)).toBeNull();
  });

  test("can be released when it has nothing open and the app carries its number", () => {
    const complete = milestone("0.3.0", { open_issues: 0, closed_issues: 1 });
    expect(missingForRelease(complete, { tauri: "0.3.0", cargo: "0.3.0" })).toEqual([]);
    expect(missingForRelease(minor, { tauri: "0.3.0", cargo: "0.2.0" })).toHaveLength(2);
    expect(missingForRelease(null, { tauri: "0.3.0", cargo: "0.3.0" })).toHaveLength(1);
  });
});

describe("upkeep", () => {
  test("opens the patch milestone after a release, but no minor one", () => {
    expect(planUpkeep([], [done, minor], released).open).toBe("0.2.1");
    expect(planUpkeep([], all, released).open).toBeNull();
    expect(planUpkeep([], [], null)).toEqual({ open: null, assignments: [], close: [] });
    expect(patchGoal("0.2.1")).toBe("Fixes for 0.2: bugs and security gaps, nothing new.");
  });

  test("retires the patch milestone of an older minor version", () => {
    const old = milestone("0.1.1");
    const upkeep = planUpkeep([issue(1, { milestone: old, is: ["bug"] })], [old, done], released);
    expect(upkeep).toEqual({
      open: "0.2.1",
      assignments: [{ issue: 1, version: "0.2.1" }],
      close: [old.number],
    });
  });

  test("never places new or planned open work", () => {
    expect(versionOf(issue(1, { is: ["bug"] }))).toBeNull();
    expect(versionOf(issue(2, { milestone: minor }))).toBeNull();
    expect(versionOf(issue(3, { milestone: later }))).toBeNull();
    expect(versionOf(issue(4, { milestone: done }))).toBe("0.2.1");
  });

  test("gives finished work without a version the next one", () => {
    expect(versionOf(issue(1, closed("2026-01-11T00:00:00Z")))).toBe("0.3.0");
    expect(versionOf(issue(2, { ...closed("2026-01-11T00:00:00Z"), milestone: later }))).toBe(
      "0.3.0",
    );
    const onDev = { ...closed("2026-01-09T00:00:00Z"), is: ["status: on dev"] };
    expect(versionOf(issue(3, { ...onDev, milestone: done }))).toBe("0.3.0");
    expect(versionOf(issue(4, closed("2026-01-09T00:00:00Z")))).toBeNull();
    expect(versionOf(issue(5, { ...closed("2026-01-09T00:00:00Z"), milestone: done }))).toBeNull();
    // The patch is next once it has a fix; finished work of the minor stays where it is.
    const fixed = [done, minor, milestone("0.2.1", { closed_issues: 1 })];
    const merged = { ...closed("2026-01-11T00:00:00Z"), milestone: minor };
    expect(versionOf(issue(6, merged), fixed)).toBeNull();
  });

  test("leaves pull requests, live alarms and dropped ideas alone", () => {
    const at = closed("2026-01-11T00:00:00Z");
    expect(versionOf(issue(1, { ...at, pull_request: {} }))).toBeNull();
    expect(versionOf(issue(2, { ...at, is: ["live-failure"] }))).toBeNull();
    expect(versionOf(issue(3, { state: "closed", state_reason: "not_planned" }))).toBeNull();
    expect(versionOf(issue(4, { state: "closed", state_reason: "duplicate" }))).toBeNull();
  });

  test("applies the rules to the repository", async () => {
    const sent: string[] = [];
    const answers: Record<string, unknown> = {
      releases: [
        { tag_name: "v0.2.0", draft: false, published_at: released.at },
        { tag_name: "v0.1.0", draft: false, published_at: released.at },
        { tag_name: "v0.3.0", draft: true, published_at: null },
      ],
      issues: [issue(5, { milestone: milestone("0.1.1") })],
      milestones: [milestone("0.1.1")],
    };
    const run: Run = async (args, input) => {
      if (args[0] === "-X") {
        sent.push(`${args[1]} ${args[2]} ${input}`);
        return { code: 0, out: '{"number":41}', err: "" };
      }
      const list = String(args[0]).split("/").at(-1)?.split("?")[0] as string;
      return { code: 0, out: JSON.stringify(answers[list]), err: "" };
    };
    await keepMilestones(github("owner/app", run));
    expect(sent).toEqual([
      `POST repos/owner/app/milestones {"title":"0.2.1","description":"${patchGoal("0.2.1")}"}`,
      'PATCH repos/owner/app/issues/5 {"milestone":41}',
      'PATCH repos/owner/app/milestones/11 {"state":"closed"}',
    ]);
  });
});
