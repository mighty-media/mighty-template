/**
 * Keeps the Quackback changelog in step with the GitHub releases. A release becomes a draft there,
 * linked to the roadmap posts of its issues, and the team polishes and publishes it. The published
 * text flows back into the GitHub release, so both say the same. A hidden marker in the release
 * notes holds the link, so that renaming an entry never makes a second one.
 */
import type { GitHub } from "./github.ts";
import type { Issue } from "./issues.ts";
import { linkedPost, type Quackback, stripComments } from "./roadmap.ts";

/** Releases older than these are settled. */
const RECENT = 10;
const MARKER = /<!-- changelog: ([\w-]+) -->/;
/** GitHub refuses release notes over 125,000 characters, and the marker needs room too. */
const MAX_NOTES = 120_000;

interface Release {
  readonly id: number;
  readonly tag_name: string;
  readonly name: string | null;
  readonly body: string | null;
  readonly draft: boolean;
}

/** The posts of the issues in the release's milestone, so that their voters hear about it. */
async function postsOf(github: GitHub, version: string): Promise<string[]> {
  const milestones = await github.all<{ number: number; title: string }>("milestones?state=all");
  const milestone = milestones.find((candidate) => candidate.title === version);
  if (!milestone) return [];
  const issues = await github.all<Issue>(`issues?milestone=${milestone.number}&state=closed`);
  return issues.flatMap((issue) => linkedPost(issue) ?? []);
}

export async function syncChangelog(api: Quackback, github: GitHub): Promise<void> {
  const releases = await github.get<Release[]>(`releases?per_page=${RECENT}`);
  const entries = await api.changelog();
  for (const release of releases.filter((candidate) => !candidate.draft)) {
    const marked = MARKER.exec(release.body ?? "")?.[1];
    const notes = (release.body ?? "").replace(MARKER, "").trim();
    const write = (text: string, id: string) =>
      github.send("PATCH", `releases/${release.id}`, {
        body: `${text}\n\n<!-- changelog: ${id} -->`,
      });
    if (!marked) {
      const title = release.name || release.tag_name;
      // A run that broke off after drafting finds its draft by the title again.
      const id =
        entries.find((entry) => entry.title === title)?.id ??
        (
          await api.draft({
            title,
            content: notes || title,
            linkedPostIds: await postsOf(github, release.tag_name.replace(/^v/, "")),
          })
        ).id;
      await write(notes, id);
      continue;
    }
    // A deleted entry is left alone, and a draft is still being written.
    const entry = entries.find((candidate) => candidate.id === marked);
    // Written outside this repository: hidden comments go, and it must fit into the notes.
    const text = entry?.publishedAt ? stripComments(entry.content).slice(0, MAX_NOTES).trim() : "";
    if (text && text !== notes) await write(text, marked);
  }
}
