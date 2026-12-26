/** Decides whether AI agents may merge a pull request into `dev` without a person. */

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
}

/** The job names of CI and of the spec gate. */
const REQUIRED_CHECKS = ["approval", "gate"];
/** Branches that agents and translation tools use. People merge their own branches. */
const AGENT_BRANCH = /^(claude|agent|translations|docs-snapshot)([/-]|$)/;
const HOLD_LABELS = ["hold", "needs: human"];
/**
 * These run in jobs that hold keys (`bunfig.toml` can preload code there), so only a person merges
 * them. Everything else reaches `main` through a person anyway.
 */
const PROTECTED = /^(\.github\/|scripts\/|bunfig\.toml$)/;
/** The rules, the database history and the checks' settings. */
const RULES =
  /^(AGENTS\.md$|CLAUDE\.md$|VALUES\.md$|LICENSE$|appwrite\/migrations\/|biome\.json$|deny\.toml$|.*playwright[^/]*\.config\.ts$)/;
const TEST_FILE = /(\.(test|spec)\.tsx?$|(^|\/)tests?(\.rs$|\/)|(^|\/)(e2e|live)\/)/;

/** Changing or deleting existing tests could hide a problem; adding tests cannot. */
const weakensTests = (file: ChangedFile) =>
  file.status !== "added" &&
  (TEST_FILE.test(file.filename) || TEST_FILE.test(file.previousFilename ?? ""));

const matches = (pattern: RegExp, file: ChangedFile) =>
  pattern.test(file.filename) || pattern.test(file.previousFilename ?? "");

export function protectedFiles(files: readonly ChangedFile[]): string[] {
  return files.filter((file) => matches(PROTECTED, file)).map((file) => file.filename);
}

/** What a person should look at closely before it reaches production. */
export function worthALook(files: readonly ChangedFile[]): string[] {
  return files
    .filter((file) => matches(PROTECTED, file) || matches(RULES, file) || weakensTests(file))
    .map((file) => file.filename);
}

/** The reasons against an automatic merge; an empty list allows it. */
export function refusals(pull: Candidate): string[] {
  const reasons: string[] = [];
  if (pull.base !== "dev") reasons.push("only pull requests into dev");
  if (!pull.sameRepository) reasons.push("comes from a fork");
  if (!AGENT_BRANCH.test(pull.branch)) reasons.push("not a branch of an agent");
  if (pull.draft) reasons.push("draft");
  const hold = pull.labels.filter((label) => HOLD_LABELS.includes(label));
  if (hold.length) reasons.push(`label ${hold.join(", ")}`);
  const guarded = protectedFiles(pull.files);
  if (guarded.length) reasons.push(`protected files: ${guarded.join(", ")}`);
  if (/^translations([/-]|$)/.test(pull.branch)) {
    const other = pull.files.filter((file) => !file.filename.startsWith("messages/"));
    if (other.length) reasons.push("translations may only change messages/");
  }
  for (const check of REQUIRED_CHECKS) {
    if (pull.checks.get(check) !== "success") reasons.push(`check "${check}" has not passed`);
  }
  if (pull.statuses.get("ai-consensus") !== "success") reasons.push("no AI consensus");
  if (pull.changesRequested) reasons.push("a reviewer requested changes");
  if (pull.devIsRed && !/^(fix|revert)(\([^)]*\))?!?:/.test(pull.title)) {
    reasons.push("dev is failing its live tests: only fix: and revert: may merge");
  }
  return reasons;
}
