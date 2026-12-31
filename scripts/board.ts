/**
 * CI entry of `board.yml`. Needs `REPO` and `GH_TOKEN`. `MERGED_PR` names the pull request of a
 * run that has no event of its own (see `lib/after-merge.ts`).
 *
 *   bun scripts/board.ts stage   moves status labels after an issue, pull request or release
 *   bun scripts/board.ts milestones   keeps patch milestones and places finished work
 *   bun scripts/board.ts triage   places new issues in a milestone (needs the reviewer keys)
 *   bun scripts/board.ts recheck   checks the release pull request again
 *   bun scripts/board.ts sync    mirrors the labels on the project board and the public roadmap
 *   bun scripts/board.ts changelog   adds each GitHub release to the Quackback changelog
 */
import { type MergedPull, mergedPull } from "./lib/after-merge.ts";
import { syncChangelog } from "./lib/changelog.ts";
import { chat } from "./lib/chat.ts";
import { parseSpec } from "./lib/gate.ts";
import { commandRunner, github } from "./lib/github.ts";
import { close, type Issue, setStage } from "./lib/issues.ts";
import { keepMilestones } from "./lib/milestones.ts";
import { syncBoard } from "./lib/project.ts";
import { recheckReadiness } from "./lib/release-pr.ts";
import { freeServices } from "./lib/reviewers.ts";
import { quackback, roadmapSettings, syncRoadmap } from "./lib/roadmap.ts";
import { applies, type Move, onIssue, onPull, onRelease, referencedIssues } from "./lib/stage.ts";
import { labelOf } from "./lib/stages.ts";
import { askInTurn, triage } from "./lib/triage.ts";

const { REPO, GITHUB_EVENT_NAME, GITHUB_EVENT_PATH, GITHUB_SHA, MERGED_PR, PROJECT_TOKEN } =
  process.env;
if (!REPO) throw new Error("REPO is required");
const api = github(REPO);

interface Event {
  action: string;
  issue: { number: number; state_reason: string | null; labels: { name: string }[] };
  label?: { name: string };
  pull_request: Omit<MergedPull, "base">;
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
    const waiting = await api.all<Issue>(`issues?state=all&labels=${label}`);
    const issues = waiting.map((issue) => ({
      number: issue.number,
      labels: issue.labels.map((entry) => entry.name),
      notPlanned: issue.state_reason === "not_planned",
    }));
    return onRelease(issues, GITHUB_SHA ?? "");
  }
  if (MERGED_PR) {
    const merged = await mergedPull(api, MERGED_PR);
    return merged ? pullMoves("closed", merged) : [];
  }
  const event: Event = await Bun.file(GITHUB_EVENT_PATH ?? "").json();
  if (GITHUB_EVENT_NAME === "issues") {
    return onIssue({
      action: event.action,
      number: event.issue.number,
      labels: event.issue.labels.map((label) => label.name),
      added: event.label?.name,
      reason: event.issue.state_reason,
    });
  }
  return pullMoves(event.action, event.pull_request);
}

async function pullMoves(action: string, pull: Event["pull_request"]): Promise<Move[]> {
  const files = (await api.all<{ filename: string }>(`pulls/${pull.number}/files`)).map(
    (file) => file.filename,
  );
  const approved = pull.merged
    ? await approvedSpecs(files, pull.merge_commit_sha ?? "dev")
    : new Set<number>();
  return onPull({
    action,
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
  const labels = issue.labels.map((label) => label.name);
  if (!applies(move, { labels, open: issue.state === "open" })) return;
  if (move.column) await setStage(api, issue, move.column);
  if (move.close) {
    await close(api, issue.number, typeof move.close === "string" ? move.close : undefined);
  }
  console.log(`#${issue.number} → ${move.column}`);
}

async function syncProjects(): Promise<void> {
  if (!PROJECT_TOKEN) {
    console.log("No PROJECT_TOKEN, so there is no project board to keep in step.");
    return;
  }
  const projects = github(REPO as string, commandRunner("gh", { GH_TOKEN: PROJECT_TOKEN }));
  await syncBoard(projects, api, REPO as string);
}

async function syncSupport(): Promise<void> {
  const roadmap = roadmapSettings(process.env);
  if (!roadmap) {
    console.log("No Quackback settings, so there is no public roadmap to keep in step.");
    return;
  }
  await syncRoadmap(quackback(roadmap), api, REPO as string, roadmap);
}

async function changelog(): Promise<void> {
  const roadmap = roadmapSettings(process.env);
  if (!roadmap) {
    console.log("No Quackback settings, so there is no changelog to keep in step.");
    return;
  }
  // The changelog module can be switched off in Quackback; that is no failure.
  await syncChangelog(quackback(roadmap), api).catch((error) =>
    console.log(`::warning::Changelog not synced: ${(error as Error).message}`),
  );
}

async function sync(): Promise<void> {
  // The board and the portal do not depend on each other: a problem with one must not stop the
  // other.
  const failures: string[] = [];
  await syncProjects().catch((error) =>
    failures.push(`Board (check the rights of PROJECT_TOKEN): ${(error as Error).message}`),
  );
  await syncSupport().catch((error) => failures.push(`Portal: ${(error as Error).message}`));
  if (failures.length > 0) throw new Error(failures.join("\n"));
}

const command = process.argv[2];
if (command === "stage") for (const move of await moves()) await apply(move);
else if (command === "milestones") {
  for (const { issue, version } of (await keepMilestones(api)).assignments) {
    console.log(`#${issue} → milestone ${version}`);
  }
} else if (command === "triage") {
  const services = freeServices(process.env);
  if (services.length === 0) console.log("No reviewer keys, so new issues stay unplaced.");
  else {
    for (const issue of await triage(api, askInTurn(services, chat)))
      console.log(`#${issue} placed`);
  }
} else if (command === "recheck") {
  if (await recheckReadiness(api, REPO.split("/")[0] as string)) console.log("Checking again.");
} else if (command === "sync") await sync();
else if (command === "changelog") await changelog();
else throw new Error("Use: bun scripts/board.ts stage|milestones|triage|recheck|sync|changelog");
