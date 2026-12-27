import { describe, expect, test } from "bun:test";
import { github, type Run } from "../lib/github.ts";
import {
  assignMilestones,
  type Milestone,
  type PlannedIssue,
  planMilestones,
} from "../lib/milestones.ts";

const released = { version: "0.1.0", at: "2026-01-10T00:00:00Z" };

const milestone = (title: string, state: Milestone["state"] = "open"): Milestone => ({
  number: Number(title.split(".")[1]),
  title,
  state,
});

const milestones = [milestone("0.1.0", "closed"), milestone("0.3.0"), milestone("0.2.0")];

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

const versionOf = (given: PlannedIssue, all = milestones) => {
  const assignments = planMilestones([given], all, released);
  expect(assignments.length).toBeLessThanOrEqual(1);
  return assignments[0]?.version ?? null;
};

describe("milestones", () => {
  test("gives bugs and started work the next release, ideas the last planned one", () => {
    expect(versionOf(issue(1, { is: ["bug", "status: backlog"] }))).toBe("0.2.0");
    expect(versionOf(issue(2, { is: ["status: design"] }))).toBe("0.2.0");
    expect(versionOf(issue(3, { is: ["enhancement", "status: backlog"] }))).toBe("0.3.0");
    expect(versionOf(issue(4))).toBe("0.3.0");
  });

  test("moves finished work that is not out yet into the next release", () => {
    expect(versionOf(issue(1, closed("2026-01-11T00:00:00Z")))).toBe("0.2.0");
    expect(
      versionOf(issue(2, { ...closed("2026-01-11T00:00:00Z"), milestone: milestones[1] })),
    ).toBe("0.2.0");
    expect(versionOf(issue(3, { ...closed("2026-01-09T00:00:00Z"), is: ["status: on dev"] }))).toBe(
      "0.2.0",
    );
    expect(versionOf(issue(4, closed("2026-01-09T00:00:00Z")))).toBeNull();
  });

  test("keeps what a person planned, but not a version that is already out", () => {
    expect(versionOf(issue(1, { milestone: milestones[1] }))).toBeNull();
    expect(versionOf(issue(2, { milestone: milestone("0.1.0") }))).toBe("0.2.0");
  });

  test("takes reopened and newly finished work out of a released milestone", () => {
    const out = milestones[0] as Milestone;
    expect(versionOf(issue(1, { milestone: out }))).toBe("0.2.0");
    const merged = { ...closed("2026-01-11T00:00:00Z"), is: ["status: on dev"], milestone: out };
    expect(versionOf(issue(2, merged))).toBe("0.2.0");
    expect(versionOf(issue(3, { ...closed("2026-01-09T00:00:00Z"), milestone: out }))).toBeNull();
  });

  test("leaves pull requests, live alarms and dropped ideas alone", () => {
    expect(versionOf(issue(1, { pull_request: {} }))).toBeNull();
    expect(versionOf(issue(2, { is: ["bug", "live-failure"] }))).toBeNull();
    expect(versionOf(issue(3, { state: "closed", state_reason: "not_planned" }))).toBeNull();
    expect(versionOf(issue(4, { state: "closed", state_reason: "duplicate" }))).toBeNull();
  });

  test("names the next minor version when nothing is planned", () => {
    expect(versionOf(issue(1), [])).toBe("0.2.0");
    expect(planMilestones([issue(1)], [], null)).toEqual([{ issue: 1, version: "0.1.0" }]);
  });

  test("creates a missing milestone once and assigns the issues", async () => {
    const sent: string[] = [];
    const asked: string[] = [];
    const created = 41;
    const answers: Record<string, unknown> = {
      releases: [
        { tag_name: "v0.1.0", draft: false, published_at: released.at },
        { tag_name: "v0.0.1", draft: false, published_at: released.at },
        { tag_name: "v0.2.0", draft: true, published_at: null },
      ],
      issues: [issue(5), issue(6, closed("2026-01-11T00:00:00Z"))],
      milestones: [],
    };
    const run: Run = async (args, input) => {
      if (args[0] === "-X") {
        sent.push(`${args[1]} ${args[2]} ${input}`);
        return { code: 0, out: `{"number":${created}}`, err: "" };
      }
      const list = String(args[0]).split("/").at(-1)?.split("?")[0] as string;
      asked.push(String(args[0]));
      return { code: 0, out: JSON.stringify(answers[list]), err: "" };
    };
    await assignMilestones(github("owner/app", run));
    expect(asked).toContain("repos/owner/app/issues?state=all&per_page=100&page=1");
    expect(sent).toEqual([
      'POST repos/owner/app/milestones {"title":"0.2.0"}',
      'PATCH repos/owner/app/issues/5 {"milestone":41}',
      'PATCH repos/owner/app/issues/6 {"milestone":41}',
    ]);
  });
});
