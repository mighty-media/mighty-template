/**
 * Turns the results of the live test jobs into a commit status and an issue. The status
 * "live-tests" gates releases to main; the issue keeps the failure visible until it is gone.
 */
import type { GitHub } from "./github.ts";
import type { Issue } from "./issues.ts";

export type JobResult = "success" | "failure" | "cancelled" | "skipped";

export interface Run {
  readonly sha: string;
  /** The workflow run, with the logs. */
  readonly url: string;
  readonly jobs: Readonly<Record<string, { result: JobResult }>>;
}

const ISSUE_LABEL = "live-failure";

export const failedJobs = (run: Run): string[] =>
  Object.entries(run.jobs)
    .filter(([, job]) => job.result === "failure")
    .map(([name]) => name);

/** A cancelled run says nothing about the code, so it is an error, not a failure. */
export function status(run: Run): "success" | "failure" | "error" {
  if (failedJobs(run).length > 0) return "failure";
  return Object.values(run.jobs).some((job) => job.result === "cancelled") ? "error" : "success";
}

export async function report(github: GitHub, run: Run): Promise<void> {
  const state = status(run);
  const failed = failedJobs(run);
  const description =
    state === "success" ? "All live tests passed" : `Failed: ${failed.join(", ") || "cancelled"}`;
  await github.send("POST", `statuses/${run.sha}`, {
    state,
    context: "live-tests",
    description: description.slice(0, 140),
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
