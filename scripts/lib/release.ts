/**
 * A merge into `main` is a release: a tag `vX.Y.Z` with notes made from the milestone of the same
 * name (its description, then its issues), which then closes. It stays a draft until its files are
 * built and tested (specs/0012). Running it again changes nothing that is public.
 */
import type { GitHub } from "./github.ts";
import type { Issue } from "./issues.ts";
import { defuse } from "./roadmap.ts";
import { HIDDEN_LABELS } from "./stages.ts";

interface Milestone {
  readonly number: number;
  readonly title: string;
  readonly state: "open" | "closed";
  readonly open_issues: number;
  readonly description: string | null;
}

/** What stands between these is written for users and goes into the portal changelog too. */
export const PORTAL = { start: "<!-- portal-start -->", end: "<!-- portal-end -->" };

const has = (issue: Issue, label: string) => issue.labels.some((entry) => entry.name === label);

/** The issues users may hear of: no pull requests, internal work or dropped ideas. */
export const publicIssues = (issues: readonly Issue[]) =>
  issues.filter(
    (issue) =>
      !issue.pull_request &&
      issue.state_reason !== "not_planned" &&
      !HIDDEN_LABELS.some((label) => has(issue, label)),
  );

/** A title is words, not Markdown: no link, picture or tag made from someone else's text. */
const words = (title: string) => defuse(title).replace(/[\\<[\]]/g, "\\$&");

/** Said when nothing is public, so that hidden work never fills the gap. */
const QUIET = "Small improvements and fixes behind the scenes.";

const APPS = "Apps for Linux, Windows, macOS and Android";
/** Android files need a key (release.yml), so a release may hold none. */
const APPS_WITHOUT_ANDROID = "Apps for Linux, Windows and macOS";

export interface Release {
  readonly repo: string;
  readonly version: string;
  /** The description of the milestone: what the release brings, in words for users. */
  readonly story: string;
  readonly issues: readonly Issue[];
  /** The tag of the release before, for the list of all changes. */
  readonly previous: string | null;
}

function sections(issues: readonly Issue[]): string[] {
  const shown = publicIssues(issues);
  const fixed = shown.filter((issue) => has(issue, "bug"));
  const other = shown.filter((issue) => !has(issue, "bug"));
  const documented = other.filter((issue) => has(issue, "documentation"));
  const section = (heading: string, list: readonly Issue[]) => {
    const lines = list.map((issue) => `- ${words(issue.title)} (#${issue.number})`);
    return lines.length ? `## ${heading}\n\n${lines.join("\n")}` : "";
  };
  return [
    section(
      "✨ New and better",
      other.filter((issue) => !documented.includes(issue)),
    ),
    section("🐛 Fixed", fixed),
    section("📚 Documentation", documented),
  ].filter(Boolean);
}

/** The notes on GitHub. They are never left to GitHub, which would list every pull request. */
export function releaseNotes({ repo, version, story, issues, previous }: Release): string {
  // A line `---` ends the story: what follows in the description is for the team.
  const forUsers =
    defuse(story)
      .split(/^---\s*$/m)[0]
      ?.trim() ?? "";
  const told = [forUsers, ...sections(issues)].filter(Boolean);
  const home = `https://github.com/${repo}`;
  const guide = `${home}/blob/v${version}/apps/website/content/docs/self-hosting.mdx`;
  return [
    `🎉 **Version ${version} is here!**`,
    PORTAL.start,
    ...(told.length > 0 ? told : [QUIET]),
    PORTAL.end,
    "## 🚀 Get it",
    `${APPS} are under **Assets** below. [Which file is mine?](${home}/blob/v${version}/apps/website/content/docs/native.mdx)`,
    `Run it on your own server with Docker: [self-hosting guide](${guide}).`,
    previous ? `[All changes since ${previous}](${home}/compare/${previous}...v${version})` : "",
    "## 💬 Tell us what you think",
    `Found a bug or have an idea? The [README](${home}#readme) shows where to tell us.`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** `null` for a 404, which is how GitHub says that something does not exist. */
async function find<T>(github: GitHub, path: string): Promise<T | null> {
  try {
    return await github.get<T>(path);
  } catch (error) {
    if (!(error as Error).message.includes("HTTP 404")) throw error;
    return null;
  }
}

export async function exists(github: GitHub, tag: string): Promise<boolean> {
  return (await find(github, `releases/tags/${tag}`)) !== null;
}

/** The notes `version` would get now, and its milestone. */
export async function notesFor(github: GitHub, version: string) {
  const milestones = await github.all<Milestone>("milestones?state=all");
  const milestone = milestones.find((candidate) => candidate.title === version);
  const issues = milestone
    ? await github.all<Issue>(`issues?milestone=${milestone.number}&state=closed`)
    : [];
  const latest = await find<{ tag_name: string }>(github, "releases/latest");
  const notes = releaseNotes({
    repo: github.repo,
    version,
    story: milestone?.description ?? "",
    issues,
    previous: latest?.tag_name ?? null,
  });
  return { milestone, notes };
}

/** What the release job tells the build jobs: the version, but only when it is not out yet. */
export function releaseOutput(result: "drafted" | "exists", version: string): string {
  return result === "drafted" ? `version=${version}\n` : "";
}

interface Draft {
  readonly id: number;
  readonly tag_name: string;
  readonly draft: boolean;
  readonly body: string | null;
  readonly assets: readonly { readonly name: string }[];
}

/** The notes are written before the builds, so only now is it known which files there are. */
function forFiles({ body, assets }: Draft): { body?: string } {
  if (!body || assets.some((asset) => asset.name.endsWith(".apk"))) return {};
  return { body: body.replace(APPS, APPS_WITHOUT_ANDROID) };
}

/** A draft has no tag yet, so GitHub only finds it in the list. */
async function findDraft(github: GitHub, tag: string): Promise<Draft | undefined> {
  const releases = await github.all<Draft>("releases");
  return releases.find((release) => release.draft && release.tag_name === tag);
}

function tagOf(version: string): string {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`The version "${version}" is not x.y.z`);
  return `v${version}`;
}

/**
 * Writes the release of `version` at `sha` as a draft that only the team sees, until everything
 * is built and tested. A draft of an earlier, failed run is brought up to date.
 */
export async function draftRelease(
  github: GitHub,
  version: string,
  sha: string,
): Promise<"drafted" | "exists"> {
  const tag = tagOf(version);
  if (await exists(github, tag)) return "exists";
  const { notes } = await notesFor(github, version);
  const release = {
    tag_name: tag,
    target_commitish: sha,
    name: `Version ${version}`,
    body: notes,
    draft: true,
  };
  const draft = await findDraft(github, tag);
  if (draft) await github.send("PATCH", `releases/${draft.id}`, release);
  else await github.send("POST", "releases", release);
  return "drafted";
}

/** Makes the tested draft public and closes its finished milestone. */
export async function publishRelease(github: GitHub, version: string): Promise<void> {
  const tag = tagOf(version);
  if (!(await exists(github, tag))) {
    const draft = await findDraft(github, tag);
    if (!draft) throw new Error(`There is no draft of ${tag} to publish`);
    const change = { draft: false, make_latest: "true", ...forFiles(draft) };
    await github.send("PATCH", `releases/${draft.id}`, change);
  }
  // Also when the release is already public: an earlier run may have stopped in between.
  const { milestone } = await notesFor(github, version);
  if (milestone?.state === "open" && milestone.open_issues === 0) {
    await github.send("PATCH", `milestones/${milestone.number}`, { state: "closed" });
  }
}
