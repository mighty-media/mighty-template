/**
 * CI entry of `board.yml`. Needs `REPO` and `GH_TOKEN`.
 *
 *   bun scripts/board.ts stage   moves status labels after an issue, pull request or release
 *   bun scripts/board.ts sync    mirrors the labels on the project board and the public roadmap
 */
import { parseSpec } from "./lib/gate.ts";
import { commandRunner, github } from "./lib/github.ts";
import { close, type Issue, reopen, setStage } from "./lib/issues.ts";
import { syncBoard } from "./lib/project.ts";
import { quackback, roadmapSettings, syncRoadmap } from "./lib/roadmap.ts";
import { type Move, onIssue, onPull, onRelease, referencedIssues } from "./lib/stage.ts";
import { labelOf } from "./lib/stages.ts";

const { REPO, GITHUB_EVENT_NAME, GITHUB_EVENT_PATH, GITHUB_SHA, PROJECT_TOKEN } = process.env;
if (!REPO) throw new Error("REPO is required");
const api = github(REPO);

interface Event {
  action: string;
  issue: { number: number; labels: { name: string }[] };
  label?: { name: string };
  pull_request: {
    number: number;
    draft: boolean;
    merged: boolean;
    body: string | null;
    merge_commit_sha: string | null;
  };
}

/** Which specs of a merged pull request are approved. */
async function approvedSpecs(files: readonly string[], ref: string): Promise<Set<number>> {
  const approved = new Set<number>();
  for (const file of files.filter((name) => /^specs\/\d{4}-.+\.md$/.test(name))) {
    const text = await api.file(file, ref);
    if (text && parseSpec(text).status === "approved") {
      for (const issue of referencedIssues("", [file])) approved.add(issue);
    }
  }
  return approved;
}

async function moves(): Promise<Move[]> {
  if (GITHUB_EVENT_NAME === "push") {
    const label = encodeURIComponent(labelOf("On dev") as string);
    const waiting = await api.all<Issue>(`issues?state=open&labels=${label}`);
    const issues = waiting.map((issue) => ({
      number: issue.number,
      labels: issue.labels.map((entry) => entry.name),
    }));
    return onRelease(issues, GITHUB_SHA ?? "");
  }
  const event: Event = await Bun.file(GITHUB_EVENT_PATH ?? "").json();
  if (GITHUB_EVENT_NAME === "issues") {
    return onIssue({
      action: event.action,
      number: event.issue.number,
      labels: event.issue.labels.map((label) => label.name),
      added: event.label?.name,
    });
  }
  const pull = event.pull_request;
  const files = (await api.all<{ filename: string }>(`pulls/${pull.number}/files`)).map(
    (file) => file.filename,
  );
  const approved = pull.merged
    ? await approvedSpecs(files, pull.merge_commit_sha ?? "dev")
    : new Set<number>();
  return onPull({
    action: event.action,
    draft: pull.draft,
    merged: pull.merged,
    body: pull.body ?? "",
    files,
    approved: (issue) => approved.has(issue),
  });
}

async function apply(move: Move): Promise<void> {
  const issue = await api.get<Issue>(`issues/${move.issue}`).catch(() => null);
  if (!issue || issue.pull_request) return;
  if (move.close) return close(api, issue.number, move.close);
  if (move.reopen && issue.state === "closed") await reopen(api, issue.number);
  if (move.column) await setStage(api, issue, move.column);
  console.log(`#${issue.number} → ${move.column}`);
}

async function sync(): Promise<void> {
  if (PROJECT_TOKEN) {
    const projects = github(REPO as string, commandRunner("gh", { GH_TOKEN: PROJECT_TOKEN }));
    await syncBoard(projects, api, REPO as string);
  } else {
    console.log("No PROJECT_TOKEN, so there is no project board to keep in step.");
  }
  const roadmap = roadmapSettings(process.env);
  if (roadmap) await syncRoadmap(quackback(roadmap), api, REPO as string, roadmap);
  else console.log("No Quackback settings, so there is no public roadmap to keep in step.");
}

const command = process.argv[2];
if (command === "stage") for (const move of await moves()) await apply(move);
else if (command === "sync") await sync();
else throw new Error("Use: bun scripts/board.ts stage|sync");
