/** Changes to one issue, used by the stage rules, the board and the roadmap. */
import type { GitHub } from "./github.ts";
import { type Column, isStatusLabel, labelOf } from "./stages.ts";

export interface Issue {
  readonly number: number;
  readonly state: "open" | "closed";
  readonly state_reason: string | null;
  readonly title: string;
  readonly body: string | null;
  readonly html_url: string;
  readonly labels: readonly { name: string }[];
  /** Set when the number belongs to a pull request. */
  readonly pull_request?: unknown;
}

/** Replaces the status label, keeping every other label. */
export async function setStage(github: GitHub, issue: Issue, column: Column): Promise<void> {
  const current = issue.labels.map((label) => label.name);
  const stage = labelOf(column);
  const labels = [...current.filter((label) => !isStatusLabel(label)), ...(stage ? [stage] : [])];
  if (labels.length === current.length && labels.every((label) => current.includes(label))) return;
  await github.send("PUT", `issues/${issue.number}/labels`, { labels });
}

export const reopen = (github: GitHub, number: number) =>
  github.send("PATCH", `issues/${number}`, { state: "open" });

export async function close(github: GitHub, number: number, comment?: string): Promise<void> {
  if (comment) await github.send("POST", `issues/${number}/comments`, { body: comment });
  await github.send("PATCH", `issues/${number}`, { state: "closed", state_reason: "completed" });
}
