import { describe, expect, test } from "bun:test";
import { type Run as Command, github } from "../lib/github.ts";
import type { Issue } from "../lib/issues.ts";
import { failedJobs, type JobResult, report, status } from "../lib/live.ts";
import {
  openRelease,
  recheckReadiness,
  releaseBody,
  releasePreview,
  startReadiness,
  startReview,
} from "../lib/release-pr.ts";

const run = (...results: JobResult[]) => ({
  sha: "0123456789abcdef",
  url: "https://github.com/owner/app/actions/runs/1",
  jobs: Object.fromEntries(results.map((result, index) => [`job${index}`, { result }])),
});

function fake(answers: (path: string) => unknown) {
  const writes: [string, string, unknown][] = [];
  const command: Command = async (args, input) => {
    if (args[0] !== "-X") return { code: 0, out: JSON.stringify(answers(args[0] ?? "")), err: "" };
    writes.push([args[1] ?? "", args[2] ?? "", JSON.parse(input ?? "null")]);
    return { code: 0, out: '{"number":12}', err: "" };
  };
  return { api: github("owner/app", command), writes };
}

describe("live test report", () => {
  test("is red on any failure, unclear when cancelled, green otherwise", () => {
    expect(status(run("success", "skipped"))).toBe("success");
    expect(status(run("success", "cancelled"))).toBe("error");
    expect(status(run("cancelled", "failure"))).toBe("failure");
    expect(failedJobs(run("failure", "success", "failure"))).toEqual(["job0", "job2"]);
  });

  test("never counts a job that no runner took as passed", async () => {
    expect(status(run("success", "abandoned"))).toBe("error");
    const { api, writes } = fake(() => []);
    await report(api, run("success", "abandoned"));
    expect(writes[0]?.[2]).toMatchObject({ state: "error", description: "Not tested: job1" });
  });

  test("marks the commit and opens one issue for a failure", async () => {
    const { api, writes } = fake(() => []);
    await report(api, run("failure"));
    expect(writes[0]?.[1]).toBe("repos/owner/app/statuses/0123456789abcdef");
    expect(writes[0]?.[2]).toMatchObject({ state: "failure", context: "live-tests" });
    expect(writes[1]?.[2]).toMatchObject({
      title: "Live tests fail on dev",
      labels: ["live-failure", "priority: urgent", "bug", "status: ready"],
    });
  });

  test("comments on the open issue instead of opening another, and closes it when green", async () => {
    const open: Partial<Issue>[] = [{ number: 5 }];
    const red = fake(() => open);
    await report(red.api, run("failure"));
    expect(red.writes.map(([method, path]) => `${method} ${path}`)).toEqual([
      "POST repos/owner/app/statuses/0123456789abcdef",
      "POST repos/owner/app/issues/5/comments",
    ]);
    const green = fake(() => open);
    await report(green.api, run("success"));
    expect(green.writes.map(([method, path]) => `${method} ${path}`)).toEqual([
      "POST repos/owner/app/statuses/0123456789abcdef",
      "POST repos/owner/app/issues/5/comments",
      "PATCH repos/owner/app/issues/5",
    ]);
    const quiet = fake(() => []);
    await report(quiet.api, run("success"));
    await report(quiet.api, run("cancelled"));
    expect(quiet.writes.every(([, path]) => path.includes("/statuses/"))).toBe(true);
  });
});

describe("release pull request", () => {
  const commits = (...messages: string[]) => ({
    commits: messages.map((message) => ({ commit: { message } })),
    files: [{ filename: "AGENTS.md", status: "modified" }],
  });

  /** What the release flow reads before it opens anything. */
  const ready = (path: string, open_issues = 0): unknown => {
    if (path.includes("git/ref/")) return { object: { sha: "abc" } };
    if (path.includes("milestones?"))
      return [{ number: 1, title: "0.2.0", state: "open", open_issues, closed_issues: 2 }];
    if (path.includes("releases")) return [];
    if (path.includes("milestone=none")) return [{ number: 8, labels: [] }];
    return undefined;
  };

  test("lists the changes and is opened once, then updated", async () => {
    expect(releaseBody(["feat: a"], "0123456789")).toContain("- feat: a");
    expect(releaseBody(["feat: a"], "0123456789")).not.toContain("look closely");
    expect(releaseBody([], "0123456789", ["AGENTS.md"])).toContain("closely:\n\n- `AGENTS.md`");
    const answers = (open: unknown[]) => (path: string) =>
      ready(path) ??
      (path.includes("compare") ? commits("feat: a\n\nbody", "Merge branch 'x'") : open);
    const fresh = fake(answers([]));
    expect(await openRelease(fresh.api, "owner", "abc")).toBe(12);
    expect(fresh.writes[0]).toMatchObject(["POST", "repos/owner/app/pulls", { base: "main" }]);
    expect(JSON.stringify(fresh.writes[0])).toContain("`AGENTS.md`");
    expect(JSON.stringify(fresh.writes[0])).toContain("without a milestone");
    const again = fake(answers([{ number: 3 }]));
    expect(await openRelease(again.api, "owner", "abc")).toBe(3);
    expect(again.writes[0]?.[1]).toBe("repos/owner/app/pulls/3");
    // One opened by hand carries the subject of a commit and reads like a change of its own.
    expect(again.writes[0]?.[2]).toMatchObject({ title: "chore: release dev into main" });
  });

  test("waits for a complete version and for tests of the tip of dev", async () => {
    const open = fake((path) => ready(path, 1) ?? []);
    expect(await openRelease(open.api, "owner", "abc")).toBeNull();
    const moved = fake((path) => ready(path) ?? []);
    expect(await openRelease(moved.api, "owner", "older")).toBeNull();
    expect([...open.writes, ...moved.writes]).toEqual([]);
  });

  test("checks the open release again, only for a commit that had the check", async () => {
    const world = (pulls: unknown[], runs: unknown[]) =>
      fake((path) => (path.includes("/runs?") ? { workflow_runs: runs } : pulls));
    const open = [{ head: { sha: "abc" } }];
    const done = world(open, [{ id: 4, status: "completed" }]);
    expect(await recheckReadiness(done.api, "owner")).toBe(true);
    expect(done.writes[0]?.[1]).toBe("repos/owner/app/actions/runs/4/rerun");
    for (const quiet of [
      world([], []),
      world(open, []),
      world(open, [{ id: 4, status: "queued" }]),
    ]) {
      expect(await recheckReadiness(quiet.api, "owner")).toBe(false);
      expect(quiet.writes).toEqual([]);
    }
    const started = fake(() => ({}));
    expect(await startReadiness(started.api)).toBe(true);
    expect(started.writes[0]?.[2]).toEqual({ ref: "dev" });
  });

  test("shows the notes that merging would publish, or says that nothing is released", async () => {
    const world = (released: boolean, issues: unknown[]) =>
      github("owner/app", async (args) => {
        const path = args[0] ?? "";
        const missing = { code: 1, out: "", err: "HTTP 404" };
        if (path.includes("releases/tags/"))
          return released ? { code: 0, out: "{}", err: "" } : missing;
        if (path.includes("releases/latest")) return missing;
        const answer = path.includes("/milestones?")
          ? [{ number: 1, title: "0.2.0", description: "Night at last." }]
          : issues;
        return { code: 0, out: JSON.stringify(answer), err: "" };
      });
    const open = await releasePreview(
      world(false, [{ number: 3, title: "Dark", labels: [] }]),
      "0.2.0",
    );
    expect(open).toContain("Night at last.");
    expect(open).toContain("- Dark (#3)");
    const done = await releasePreview(world(true, []), "0.2.0");
    expect(done).toContain("already released");
    const bare = await releasePreview(world(false, []), "0.3.0");
    expect(bare).toContain("Small improvements and fixes behind the scenes.");
    const huge = [{ number: 3, title: "x".repeat(40_000), labels: [] }];
    const long = await releasePreview(world(false, huge), "0.2.0");
    expect(long).toContain("shortened here");
    expect(long.length).toBeLessThan(31_000);
  });

  test("does nothing without changes", async () => {
    const { api, writes } = fake((path) => ready(path) ?? commits("Merge pull request #1"));
    expect(await openRelease(api, "owner", "abc")).toBeNull();
    expect(writes).toEqual([]);
  });

  test("starts the AI review once it is on the default branch", async () => {
    const known = fake(() => ({ default_branch: "main" }));
    expect(await startReview(known.api, 3)).toBe(true);
    expect(known.writes[0]).toEqual([
      "POST",
      "repos/owner/app/actions/workflows/review.yml/dispatches",
      { ref: "main", inputs: { pr: "3" } },
    ]);
    const failing = (status: number) =>
      github("owner/app", async (args) =>
        args[0] === "-X"
          ? { code: 1, out: "", err: `gh: HTTP ${status}` }
          : { code: 0, out: '{"default_branch":"main"}', err: "" },
      );
    expect(await startReview(failing(404), 3)).toBe(false);
    expect(startReview(failing(500), 3)).rejects.toThrow("HTTP 500");
  });
});
