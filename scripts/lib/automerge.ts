/** Decides whether a pull request may merge into `dev`, and whether a person has to approve it. */
import { parseSpec, UPDATE_BOT } from "./gate.ts";
import type { LabelEvent, PostedStatus, Push } from "./review.ts";

export interface ChangedFile {
  readonly filename: string;
  /** As GitHub names it: added, modified, removed, renamed … */
  readonly status: string;
  readonly previousFilename?: string;
}

export interface Candidate {
  readonly base: string;
  readonly sameRepository: boolean;
  readonly branch: string;
  /** The login that opened it. */
  readonly author: string;
  readonly draft: boolean;
  readonly title: string;
  readonly labels: readonly string[];
  readonly files: readonly ChangedFile[];
  /** Conclusion of the newest check run of each name on the head commit. */
  readonly checks: ReadonlyMap<string, string | null>;
  /** State of each commit status on the head commit. */
  readonly statuses: ReadonlyMap<string, string>;
  readonly changesRequested: boolean;
  /** The live tests of the newest tested commit on `dev` failed. */
  readonly devIsRed: boolean;
  /** Libraries that the pull request brings in, as `name (manifest)`. */
  readonly newDependencies: readonly string[];
  /** Libraries that an update changes in a way that breaks callers; looked up for Dependabot. */
  readonly majorUpdates: readonly string[];
  /** `package.json` files whose scripts changed: they decide what the checks run. */
  readonly changedScripts: readonly string[];
  /** See `newOrApprovedSpecs`. */
  readonly newOrApprovedSpecs: readonly string[];
  /** The person whose approval counts for this commit, see `approver`. */
  readonly approvedBy: string | null;
  /** `AUTO_MERGE=off` while the merge queue runs: only what a person approved goes in. */
  readonly switchedOff: boolean;
}

export interface ReviewState {
  readonly state: string;
  readonly user: { readonly login: string; readonly type: string } | null;
}

/** Whether a person still asks for changes. Review bots only comment; the AI has its own status. */
export function changesRequested(reviews: readonly ReviewState[]): boolean {
  // The last approval or request for changes of each reviewer counts.
  const verdicts = new Map<string, string>();
  for (const review of reviews) {
    if (review.state !== "COMMENTED" && review.user?.type !== "Bot") {
      verdicts.set(review.user?.login ?? "", review.state);
    }
  }
  return [...verdicts.values()].includes("CHANGES_REQUESTED");
}

/** A person's word that they have read this version: it may merge. */
export const APPROVAL_LABEL = "merge: approved";
/** The commit status that tells the merge queue what it may merge (.github/mergify.yml). */
export const RULES_STATUS = "merge-rules";
/** Who writes the statuses of the pipeline's workflows. */
export const ACTIONS_BOT = "github-actions[bot]";
/** The queue's own pushes only bring in `dev`, so they keep an approval. */
const QUEUE_BOT = "mergify[bot]";
/** GitHub's limit for the description of a status. */
const STATUS_CHARS = 140;
/** How many of a branch's newest pushes are read at once. */
export const ACTIVITY_PAGE = 100;
/** The job names of CI and of the spec gate. */
const REQUIRED_CHECKS = ["approval", "gate"];
/** Branches that agents and translation tools use. A person approves their own branches. */
const AGENT_BRANCH = /^(claude|agent|translations|docs-snapshot)([/-]|$)/;
/** What may still merge while `dev` fails its live tests. */
const REPAIR = /^((fix|revert)(\([^)]*\))?!?:|Revert ")/;
/**
 * The foundation (AGENTS.md), which only a person merges: what runs with keys or on servers
 * (`bunfig.toml` can preload code in jobs with keys), the rules and the settings of the checks.
 */
export const PROTECTED =
  /^(\.github\/|scripts\/|deploy\/|bunfig\.toml$|biome\.json$|deny\.toml$|AGENTS\.md$|CLAUDE\.md$|VALUES\.md$|LICENSE$|apps\/website\/content\/docs\/(what-belongs-together|licence)\.mdx$)/;
/** The folders of the foundation: a file added anywhere else changes the structure. */
const FOLDERS =
  /^(apps\/(app|website)|packages\/(core|data|platform|three|ui)|functions\/api|appwrite|specs|messages)\//;
/** Adding, moving or removing one adds, moves or removes a package. */
export const MANIFEST = /(^|\/)(package\.json|Cargo\.toml)$/;
/** The database history only grows: a new migration is a feature, a rewritten one is not. */
const MIGRATION = /^appwrite\/migrations\//;
/** The database history and the live test settings. */
const RULES = /^(appwrite\/migrations\/|.*playwright[^/]*\.config\.ts$)/;
const TEST_FILE = /(\.(test|spec)\.tsx?$|(^|\/)tests?(\.rs$|\/)|(^|\/)(e2e|live)\/)/;

/** Changing or deleting existing tests could hide a problem; adding tests cannot. */
const weakensTests = (file: ChangedFile) =>
  file.status !== "added" &&
  (TEST_FILE.test(file.filename) || TEST_FILE.test(file.previousFilename ?? ""));

const matches = (pattern: RegExp, file: ChangedFile) =>
  pattern.test(file.filename) || pattern.test(file.previousFilename ?? "");

const changesStructure = (file: ChangedFile) =>
  (file.status !== "modified" && matches(MANIFEST, file)) ||
  (["added", "renamed", "copied"].includes(file.status) && !FOLDERS.test(file.filename));

export function protectedFiles(files: readonly ChangedFile[]): string[] {
  return files
    .filter((file) => matches(PROTECTED, file) || changesStructure(file))
    .map((file) => file.filename);
}

/** What a person should look at closely before it reaches production. */
export function worthALook(files: readonly ChangedFile[]): string[] {
  return files
    .filter((file) => matches(PROTECTED, file) || matches(RULES, file) || weakensTests(file))
    .map((file) => file.filename);
}

/** The specs that a `feat:` pull request can name, as the gate reads them. */
const SPEC = /^specs\/\d{4}-[a-z0-9-]+\.md$/;

/** A spec that cannot be read is not taken for a draft, so that a person looks at it. */
const isDraft = (text: string | null) => text !== null && parseSpec(text).status !== "approved";

/**
 * Specs that a person merges, because merging one gives or changes an approval. Only a spec that
 * is a draft before the change, and still a draft or removed after it, is left to the agents.
 * `before` reads a file as it is on the base branch now, `after` as the pull request leaves it.
 */
export async function newOrApprovedSpecs(
  files: readonly ChangedFile[],
  before: (path: string) => Promise<string | null>,
  after: (path: string) => Promise<string | null>,
): Promise<string[]> {
  const specs: string[] = [];
  for (const { filename, status, previousFilename = filename } of files) {
    if (!SPEC.test(filename) && !SPEC.test(previousFilename)) continue;
    const draftBefore = status !== "added" && isDraft(await before(previousFilename));
    const draftAfter =
      status === "removed" || (status === "modified" && isDraft(await after(filename)));
    if (!draftBefore || !draftAfter) specs.push(filename);
  }
  return specs;
}

/** What stands whoever asks: the change is not ready. */
function notReady(pull: Candidate): string[] {
  const reasons: string[] = [];
  if (pull.base !== "dev") reasons.push("only pull requests into dev");
  if (pull.draft) reasons.push("draft");
  if (pull.labels.includes("hold")) reasons.push("label hold");
  for (const check of REQUIRED_CHECKS) {
    if (pull.checks.get(check) !== "success") reasons.push(`check "${check}" has not passed`);
  }
  if (pull.statuses.get("ai-consensus") !== "success") reasons.push("no AI consensus");
  if (pull.changesRequested) reasons.push("a reviewer requested changes");
  if (pull.devIsRed && !REPAIR.test(pull.title)) {
    reasons.push("dev is failing its live tests: only fix: and revert: may merge");
  }
  return reasons;
}

/** What changed manifests leave to a person. */
function manifestReasons(pull: Candidate, update: boolean): string[] {
  const found: [string, readonly string[]][] = [
    ["new libraries", pull.newDependencies],
    ["major updates", update ? pull.majorUpdates : []],
    ["changes package scripts", pull.changedScripts],
  ];
  return found
    .filter(([, names]) => names.length)
    .map(([what, names]) => `${what}: ${names.join(", ")}`);
}

/** What only a person may let through, by approving. */
function forAPerson(pull: Candidate): string[] {
  const reasons: string[] = [];
  if (pull.switchedOff) reasons.push("AUTO_MERGE is off");
  if (!pull.sameRepository) reasons.push("comes from a fork");
  const update = pull.author === UPDATE_BOT && pull.branch.startsWith("dependabot/");
  if (!update && !AGENT_BRANCH.test(pull.branch)) {
    reasons.push("not a branch of an agent or of Dependabot");
  }
  if (pull.labels.includes("needs: human")) reasons.push("label needs: human");
  const guarded = protectedFiles(pull.files);
  if (guarded.length) reasons.push(`changes the foundation: ${guarded.join(", ")}`);
  reasons.push(...manifestReasons(pull, update));
  if (pull.newOrApprovedSpecs.length) {
    reasons.push(`new or approved specs: ${pull.newOrApprovedSpecs.join(", ")}`);
  }
  const rewritten = pull.files.filter(
    (file) => file.status !== "added" && matches(MIGRATION, file),
  );
  if (rewritten.length) {
    reasons.push(`rewrites migrations: ${rewritten.map((file) => file.filename).join(", ")}`);
  }
  if (/^translations([/-]|$)/.test(pull.branch)) {
    const other = pull.files.filter((file) => !file.filename.startsWith("messages/"));
    if (other.length) reasons.push("translations may only change messages/");
  }
  return reasons;
}

/** The reasons against a merge; an empty list allows it. */
export function refusals(pull: Candidate): string[] {
  const waiting = notReady(pull);
  if (pull.approvedBy) return waiting;
  const asks = forAPerson(pull);
  if (asks.length && pull.labels.includes(APPROVAL_LABEL)) {
    asks.unshift(`"${APPROVAL_LABEL}" does not count: an admin adds it after the last push`);
  }
  return [...waiting, ...asks];
}

/**
 * The person whose approval counts for `sha`: who last added the approval label, if the commit is on
 * the branch and since then only the merge queue pushed. Times and pushers come from GitHub's own
 * records, not from the commits, which can claim anything.
 */
export function approver(
  events: readonly LabelEvent[],
  pushes: readonly Push[],
  sha: string,
): string | null {
  const added = events.findLast(
    (event) => event.event === "labeled" && event.label?.name === APPROVAL_LABEL,
  );
  if (added?.actor.type !== "User" || !pushes.some((push) => push.after === sha)) return null;
  const since = Date.parse(added.created_at);
  // In the same second nobody can tell which came first, so such a push counts as unseen.
  const unseen = pushes.some(
    (push) => Date.parse(push.timestamp) >= since && push.actor?.login !== QUEUE_BOT,
  );
  // A full page that does not reach back to the label may hide such a push.
  const cut =
    pushes.length >= ACTIVITY_PAGE && pushes.every((push) => Date.parse(push.timestamp) >= since);
  return unseen || cut ? null : added.actor.login;
}

/** The candidate as its labels say now: one may have been taken away while the run judged. */
export const withLabels = (pull: Candidate, labels: readonly string[]): Candidate => ({
  ...pull,
  labels,
  approvedBy: labels.includes(APPROVAL_LABEL) ? pull.approvedBy : null,
});

/** What the writer of the statuses last said about the live tests; anyone else does not count. */
export const liveState = (statuses: readonly PostedStatus[], writer: string = ACTIONS_BOT) =>
  statuses.find((status) => status.context === "live-tests" && status.creator?.login === writer)
    ?.state;

/**
 * What one commit says about the live tests of `dev`, `undefined` when it says nothing finished. A
 * failure that Actions reported counts even before the App has repeated it; only the App's success
 * counts where there is an App.
 */
export function liveVerdict(
  statuses: readonly PostedStatus[],
  writer: string | null,
): "green" | "red" | undefined {
  const states = [liveState(statuses), writer ? liveState(statuses, writer) : undefined];
  if (states.some((state) => state === "failure" || state === "error")) return "red";
  return liveState(statuses, writer ?? ACTIONS_BOT) === "success" ? "green" : undefined;
}

/** The results that only the App of this repository may give (specs/0140). */
const PROVEN_CHECKS = REQUIRED_CHECKS;
const PROVEN_STATUSES = ["ai-consensus"];

/**
 * The checks and statuses as `writer` posted them: what a branch can post itself is dropped.
 * `posted` is newest first.
 */
export function proven(
  seen: Pick<Candidate, "checks" | "statuses">,
  posted: readonly PostedStatus[],
  writer: string,
): Pick<Candidate, "checks" | "statuses"> {
  const newest = (context: string) =>
    posted.find((status) => status.context === context && status.creator?.login === writer)?.state;
  const checks = new Map(seen.checks);
  const statuses = new Map(seen.statuses);
  for (const context of PROVEN_CHECKS) checks.set(context, newest(context) ?? null);
  for (const context of PROVEN_STATUSES) statuses.set(context, newest(context) ?? "pending");
  return { checks, statuses };
}

/** Whether GitHub refused a call. Any other failure leaves open what happened. */
export const refusedByGitHub = (error: string) => /\(HTTP 4\d\d\)/.test(error);

/** What the status `merge-rules` says about a commit. */
export function queueStatus(pull: Candidate): {
  state: "success" | "pending";
  description: string;
} {
  const [first] = refusals(pull);
  if (!first) {
    const by = pull.approvedBy ? `, approved by ${pull.approvedBy}` : "";
    return { state: "success", description: `The queue may merge this${by}` };
  }
  // Nothing left but a person's decision: say what to do.
  const ask = notReady(pull).length ? "Waits" : `Add "${APPROVAL_LABEL}" to merge`;
  // Never "failure": Mergify drops such a commit and does not take it back by itself.
  return { state: "pending", description: `${ask}: ${first}`.slice(0, STATUS_CHARS).trimEnd() };
}
