/**
 * Which slow checks a change needs (`ci.yml` and `live.yml`). The quick checks always run. A part
 * is left out only when every changed file is known not to reach it, so that a new folder is
 * tested until somebody says otherwise. Before a release everything runs.
 */
import type { GitHub } from "./github.ts";
import { exists } from "./release.ts";

export interface Scope {
  /** CI: the containers, their headers and page speed. */
  readonly containers: boolean;
  /** CI: the Rust shell of the desktop and phone apps. */
  readonly native: boolean;
  /** Live: the stack in Docker and the deployed dev site. */
  readonly web: boolean;
  /** Live: the desktop, Android and iOS apps. */
  readonly apps: boolean;
}

export const EVERYTHING: Scope = { containers: true, native: true, web: true, apps: true };

/** What is neither built nor tested: texts, settings of GitHub and the scripts of the pipeline. */
const NOTHING = [
  /\.md$/,
  /^specs\//,
  /^(LICENSE|biome\.json|deny\.toml|\.editorconfig|\.gitattributes|\.gitignore)$/,
  /^\.github\/(ISSUE_TEMPLATE|review|rulesets|stores)\//,
  /^\.github\/[^/]+\.yml$/,
  /^\.github\/workflows\/(?!(ci|live)\.yml$)/,
  /^scripts\/test\//,
  /^scripts\/(auto-merge|board|bootstrap|license-check|live-report|package-app|release|release-pr|review|spec-gate|sync)\.ts$/,
  /^scripts\/lib\/(automerge|board|bootstrap|changelog|dependencies|gate|github|issues|license|live|packaging|project|release|release-pr|review|roadmap|stage|stages|sync|together)\.ts$/,
];

const NOT_IN_CONTAINERS = [
  /^apps\/app\/(src-tauri|live|e2e|fastlane)\//,
  /^apps\/app\/Gemfile/,
  /^apps\/website\/(live|e2e)\//,
  /^\.github\/workflows\/live\.yml$/,
];

const NOT_ON_THE_WEB = [
  ...NOT_IN_CONTAINERS.slice(0, -1),
  // The page speed check of the containers covers the texts of the website.
  /^apps\/website\/content\//,
  /^scripts\/(lib\/)?(budgets|color|lighthouse)\.ts$/,
  /^\.github\/workflows\/ci\.yml$/,
];

/** The apps show the same screens as the web, which is tested there; only the shell is theirs. */
const NOT_IN_APPS = [
  /^apps\/website\//,
  /^apps\/app\/(src|public|e2e)\//,
  /^apps\/app\/live\/[^/]+\.spec\.ts$/,
  /^packages\/(ui|three)\//,
  // Texts are part of those screens.
  /^(messages|project\.inlang)\//,
  /^(functions|appwrite|deploy)\//,
  /^scripts\/(lib\/)?(appwrite-console|appwrite-deploy|budgets|ci-appwrite|color|database|lighthouse|migrate)\.ts$/,
  /^\.github\/workflows\/ci\.yml$/,
];

/** The Rust checks only read the shell's own folder, and how they run. */
const RUST_SHELL = [/^apps\/app\/src-tauri\//, /^\.github\/workflows\/ci\.yml$/, /scope\.ts$/];

export function scopeOf(files: readonly string[]): Scope {
  const touched = files.filter((file) => !NOTHING.some((pattern) => pattern.test(file)));
  const reaches = (unseen: readonly RegExp[]) =>
    touched.some((file) => !unseen.some((pattern) => pattern.test(file)));
  return {
    containers: reaches(NOT_IN_CONTAINERS),
    native: touched.some((file) => RUST_SHELL.some((pattern) => pattern.test(file))),
    web: reaches(NOT_ON_THE_WEB),
    apps: reaches(NOT_IN_APPS),
  };
}

/** GitHub lists at most this many files of a comparison and of a pull request. */
const COMPARE_LIMIT = 300;
const PULL_LIMIT = 3000;
const LOOK_BACK = 50;

interface File {
  readonly filename: string;
  readonly previous_filename?: string;
}

const names = (files: readonly File[], limit: number) =>
  files.length >= limit
    ? null
    : files.flatMap((file) => [file.filename, file.previous_filename ?? file.filename]);

/** The newest commit up to `sha` whose live tests passed, `null` when none of the last did. */
export async function lastGreen(github: GitHub, sha: string): Promise<string | null> {
  const commits = await github.get<{ sha: string }[]>(`commits?sha=${sha}&per_page=${LOOK_BACK}`);
  for (const commit of commits) {
    // The newest status of a context comes first.
    const statuses = await github.get<{ context: string; state: string }[]>(
      `commits/${commit.sha}/statuses?per_page=100`,
    );
    const live = statuses.find((status) => status.context === "live-tests");
    if (live?.state === "success") return commit.sha;
  }
  return null;
}

export interface Change {
  /** The version of the app at `sha`. */
  readonly version: string;
  readonly sha: string;
  /** The pull request, when the run checks one. */
  readonly pull: number | null;
  /** Else what to compare with: a commit, "green" for the last green live tests, or nothing. */
  readonly since: string;
}

/** The changed files, `null` when they cannot be known for sure. */
async function changedFiles(github: GitHub, change: Change): Promise<string[] | null> {
  if (change.pull !== null) {
    return names(await github.all<File>(`pulls/${change.pull}/files`), PULL_LIMIT);
  }
  const base = change.since === "green" ? await lastGreen(github, change.sha) : change.since;
  // A new branch has no commit before: GitHub says zeros.
  if (!base || /^0+$/.test(base)) return null;
  const { files } = await github.get<{ files?: File[] }>(`compare/${base}...${change.sha}`);
  return names(files ?? [], COMPARE_LIMIT);
}

export async function scopeFor(github: GitHub, change: Change): Promise<Scope> {
  // A version without a release is on its way to users: everything is tested.
  if (!(await exists(github, `v${change.version}`))) return EVERYTHING;
  const files = await changedFiles(github, change);
  return files ? scopeOf(files) : EVERYTHING;
}

/** The lines the workflow reads, one output per part. */
export const scopeOutput = (scope: Scope): string =>
  Object.entries(scope)
    .map(([part, needed]) => `${part}=${needed}\n`)
    .join("");
