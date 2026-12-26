/**
 * Adds every GitHub release to the Quackback changelog: the part of its notes written for users,
 * without emojis and issue numbers, linked to the roadmap posts of its issues. A hidden marker in
 * the release notes says that it is there, so that renaming an entry never makes a second one.
 */
import type { GitHub } from "./github.ts";
import type { Issue } from "./issues.ts";
import { PORTAL, publicIssues } from "./release.ts";
import { defuse, linkedPost, type Quackback } from "./roadmap.ts";

/** Releases older than these are settled. */
const RECENT = 10;
/** Older releases, added when the portal is set up late, are not announced to subscribers. */
const NEWS_MS = 7 * 24 * 60 * 60 * 1000;
const MARKER = /<!-- changelog: ([\w-]+) -->/;
/** GitHub refuses release notes over 125,000 characters. */
const MAX_NOTES = 125_000;
/** Pictures such as 🎉 with their modifiers and the space after them; signs like © stay. */
const EMOJI =
  /(?:\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F)(?:\uFE0F|\p{Emoji_Modifier}|\u200D\p{Extended_Pictographic})*[ \t]*/gu;

interface Release {
  readonly id: number;
  readonly tag_name: string;
  readonly name: string | null;
  readonly body: string | null;
  readonly draft: boolean;
  readonly published_at: string;
}

/** The changelog entry made from the notes of a release. */
export function changelogText(notes: string): string {
  const start = notes.indexOf(PORTAL.start);
  const end = notes.indexOf(PORTAL.end);
  const part = start >= 0 && end > start ? notes.slice(start, end) : notes;
  return defuse(part)
    .replace(EMOJI, "")
    .replace(/ \(#\d+\)$/gm, "")
    .trim();
}

/** The posts of the issues in the release's milestone, so that their voters hear about it. */
async function postsOf(github: GitHub, version: string): Promise<string[]> {
  const milestones = await github.all<{ number: number; title: string }>("milestones?state=all");
  const milestone = milestones.find((candidate) => candidate.title === version);
  if (!milestone) return [];
  const issues = await github.all<Issue>(`issues?milestone=${milestone.number}&state=closed`);
  return publicIssues(issues).flatMap((issue) => linkedPost(issue) ?? []);
}

export async function syncChangelog(api: Quackback, github: GitHub): Promise<void> {
  const releases = await github.get<Release[]>(`releases?per_page=${RECENT}`);
  const fresh = releases.filter((release) => !release.draft && !MARKER.test(release.body ?? ""));
  if (fresh.length === 0) return;
  const entries = await api.changelog();
  for (const release of fresh) {
    const notes = (release.body ?? "").trim();
    const title = (release.name || release.tag_name).replace(EMOJI, "").trim();
    // A run that broke off before marking the release finds the entry it made: same name and
    // date. A person's own entry or draft of that name is neither taken over nor written over.
    const made = entries.find(
      (entry) =>
        entry.title === title &&
        Date.parse(entry.publishedAt ?? "") === Date.parse(release.published_at),
    );
    const id =
      made?.id ??
      (
        await api.publish({
          title,
          content: changelogText(notes) || title,
          publishedAt: release.published_at,
          notify: Date.now() - Date.parse(release.published_at) < NEWS_MS,
          linkedPostIds: await postsOf(github, release.tag_name.replace(/^v/, "")),
        })
      ).id;
    const mark = `\n\n<!-- changelog: ${id} -->`;
    await github.send("PATCH", `releases/${release.id}`, {
      // Only what would not fit beside the marker is cut.
      body: `${notes.slice(0, MAX_NOTES - mark.length)}${mark}`,
    });
  }
}
