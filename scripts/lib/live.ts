/**
 * Turns the results of the live test jobs into a commit status and an issue. The status
 * "live-tests" gates releases to main; the issue keeps the failure visible until it is gone.
 */
import type { GitHub } from "./github.ts";
import type { Issue } from "./issues.ts";

/** `abandoned`: no runner took the job. GitHub reports it, though its docs do not list it. */
export type JobResult = "success" | "failure" | "cancelled" | "skipped" | "abandoned";

/** A part is fine only when its tests passed, or when nothing in it changed. */
const PASSED: readonly string[] = ["success", "skipped"];

export interface Run {
  readonly sha: string;
  /** The workflow run, with the logs. */
  readonly url: string;
  readonly jobs: Readonly<Record<string, { result: JobResult }>>;
}

const ISSUE_LABEL = "live-failure";

const jobsWhere = (run: Run, match: (result: JobResult) => boolean): string[] =>
  Object.entries(run.jobs)
    .filter(([, job]) => match(job.result))
    .map(([name]) => name);

export const failedJobs = (run: Run): string[] => jobsWhere(run, (result) => result === "failure");

/** Cancelled, abandoned or anything GitHub may add: none of them says the part works. */
const untestedJobs = (run: Run): string[] =>
  jobsWhere(run, (result) => result !== "failure" && !PASSED.includes(result));

/** A job that did not run to its end says nothing about the code: an error, not a failure. */
export function status(run: Run): "success" | "failure" | "error" {
  if (failedJobs(run).length > 0) return "failure";
  return untestedJobs(run).length > 0 ? "error" : "success";
}

const describe = (run: Run): string =>
  ({
    success: "All live tests passed",
    failure: `Failed: ${failedJobs(run).join(", ")}`,
    error: `Not tested: ${untestedJobs(run).join(", ")}`,
  })[status(run)].slice(0, 140);

/** The jobs of `live.yml` that only act on the results of the others. */
const AFTER_THE_TESTS: readonly string[] = ["report", "release-pr"];

/**
 * The status of a finished live test run, read from its jobs as GitHub lists them, so that
 * `proof-live.yml` need not believe any status that the run or a branch wrote.
 */
export function liveStatus(
  sha: string,
  jobs: readonly { name: string; conclusion: string | null }[],
): { sha: string; context: "live-tests"; state: string; description: string } {
  const tested = jobs.filter((job) => !AFTER_THE_TESTS.includes(job.name));
  const run: Run = {
    sha,
    url: "",
    jobs: Object.fromEntries(
      tested.map((job) => [job.name, { result: (job.conclusion ?? "cancelled") as JobResult }]),
    ),
  };
  // A run without any job tested nothing.
  if (tested.length === 0) {
    return { sha, context: "live-tests", state: "error", description: "Not tested" };
  }
  return { sha, context: "live-tests", state: status(run), description: describe(run) };
}

export async function report(github: GitHub, run: Run): Promise<void> {
  const state = status(run);
  const failed = failedJobs(run);
  await github.send("POST", `statuses/${run.sha}`, {
    state,
    context: "live-tests",
    description: describe(run),
    target_url: run.url,
  });
  if (state === "error") return;
  const open = (await github.all<Issue>(`issues?state=open&labels=${ISSUE_LABEL}`)).find(
    (issue) => !issue.pull_request,
  );
  const short = run.sha.slice(0, 7);
  if (state === "success") {
    if (!open) return;
    await github.send("POST", `issues/${open.number}/comments`, {
      body: `The live tests pass again with ${short}: ${run.url}`,
    });
    await github.send("PATCH", `issues/${open.number}`, {
      state: "closed",
      state_reason: "completed",
    });
    return;
  }
  const what = `The live tests of ${short} failed in: ${failed.join(", ")}. ${run.url}`;
  if (open) {
    await github.send("POST", `issues/${open.number}/comments`, { body: what });
    return;
  }
  await github.send("POST", "issues", {
    title: "Live tests fail on dev",
    body: `${what}\n\nUntil they pass, only \`fix:\` and \`revert:\` pull requests are merged automatically, and dev is not released.`,
    labels: [ISSUE_LABEL, "priority: urgent", "bug", "status: ready"],
  });
}
