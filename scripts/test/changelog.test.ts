import { describe, expect, test } from "bun:test";
import { syncChangelog } from "../lib/changelog.ts";
import { github, type Run } from "../lib/github.ts";
import type { ChangelogEntry, Quackback } from "../lib/roadmap.ts";

const release = (over: Record<string, unknown> = {}) => ({
  id: 1,
  tag_name: "v0.2.0",
  name: "Version 0.2.0",
  body: "## Fixed\n\n- Sync",
  draft: false,
  ...over,
});

const entry = (over: Partial<ChangelogEntry>): ChangelogEntry => ({
  id: "changelog_1",
  title: "Version 0.2.0",
  content: "## Fixed\n\n- Sync",
  publishedAt: null,
  ...over,
});

function fake(releases: unknown[], entries: ChangelogEntry[]) {
  const drafts: unknown[] = [];
  const notes: unknown[] = [];
  const api = {
    changelog: async () => entries,
    draft: async (created: unknown) => {
      drafts.push(created);
      return { id: "changelog_2" };
    },
  } as unknown as Quackback;
  const run: Run = async (args, input) => {
    if (args[0] === "-X") {
      notes.push([args[2], JSON.parse(input ?? "{}").body]);
      return { code: 0, out: "", err: "" };
    }
    const path = args[0] as string;
    const answer = path.includes("/releases?")
      ? releases
      : path.includes("/milestones?")
        ? [{ number: 4, title: "0.2.0" }]
        : [{ body: "<!-- roadmap-post: post_a -->" }, { body: null }];
    return { code: 0, out: JSON.stringify(answer), err: "" };
  };
  return { api, github: github("owner/app", run), drafts, notes };
}

const sync = async (world: ReturnType<typeof fake>) => {
  await syncChangelog(world.api, world.github);
  return world;
};

describe("changelog", () => {
  test("drafts an entry for a new release and marks the release", async () => {
    const world = await sync(fake([release()], []));
    expect(world.drafts).toEqual([
      { title: "Version 0.2.0", content: "## Fixed\n\n- Sync", linkedPostIds: ["post_a"] },
    ]);
    expect(world.notes).toEqual([
      ["repos/owner/app/releases/1", "## Fixed\n\n- Sync\n\n<!-- changelog: changelog_2 -->"],
    ]);
  });

  test("uses a draft left behind, and works without a milestone", async () => {
    const left = await sync(fake([release()], [entry({})]));
    expect(left.drafts).toEqual([]);
    expect(left.notes[0]).toEqual([
      "repos/owner/app/releases/1",
      "## Fixed\n\n- Sync\n\n<!-- changelog: changelog_1 -->",
    ]);
    const other = await sync(fake([release({ tag_name: "v9.0.0", name: null, body: null })], []));
    expect(other.drafts).toEqual([{ title: "v9.0.0", content: "v9.0.0", linkedPostIds: [] }]);
  });

  test("takes no hidden comment, mention or endless text from the portal", async () => {
    const marked = release({ body: "old\n\n<!-- changelog: changelog_1 -->" });
    const content = `New<!-- changelog: changelog_9 --> words @octocat ${"x".repeat(130_000)}`;
    const hostile = entry({ content, publishedAt: "2026-01-01T00:00:00Z" });
    const [[, body]] = (await sync(fake([marked], [hostile]))).notes as [[string, string]];
    expect(body.startsWith("New words @\u200boctocat x")).toBe(true);
    expect(body.match(/<!--/g)).toHaveLength(1);
    expect(body.endsWith("\n\n<!-- changelog: changelog_1 -->")).toBe(true);
    expect(body.length).toBeLessThan(125_000);
    // What it wrote is what it reads next time, so it writes only once.
    const again = await sync(fake([release({ body })], [hostile]));
    expect(again.notes).toEqual([]);
  });

  test("brings the published text back, and nothing else", async () => {
    const marked = release({ body: "old\n\n<!-- changelog: changelog_1 -->" });
    const published = entry({ content: "New words\n", publishedAt: "2026-01-01T00:00:00Z" });
    const world = await sync(fake([marked], [published]));
    expect(world.notes).toEqual([
      ["repos/owner/app/releases/1", "New words\n\n<!-- changelog: changelog_1 -->"],
    ]);
    for (const quiet of [
      fake([marked], [entry({ content: "New words" })]),
      fake([marked], []),
      fake([release({ body: "New words\n\n<!-- changelog: changelog_1 -->" })], [published]),
      fake([release({ draft: true })], []),
    ]) {
      await sync(quiet);
      expect([quiet.drafts, quiet.notes]).toEqual([[], []]);
    }
  });
});
