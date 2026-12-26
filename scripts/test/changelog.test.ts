import { describe, expect, test } from "bun:test";
import { changelogText, syncChangelog } from "../lib/changelog.ts";
import { github, type Run } from "../lib/github.ts";
import type { ChangelogEntry, Quackback } from "../lib/roadmap.ts";

// GitHub writes dates without milliseconds, Quackback with them.
const PUBLISHED = new Date(Date.now() - 60_000).toISOString().replace(/\.\d+Z$/, "Z");
const STORED = new Date(PUBLISHED).toISOString();
const NOTES = [
  "🎉 **Version 0.2.0 is here!**",
  "<!-- portal-start -->",
  "Night at last.",
  "## 🐛 Fixed",
  "- Sync (#3)",
  "<!-- portal-end -->",
  "## 🚀 Get it",
].join("\n\n");

const release = (over: Record<string, unknown> = {}) => ({
  id: 1,
  tag_name: "v0.2.0",
  name: "Version 0.2.0",
  body: NOTES,
  draft: false,
  published_at: PUBLISHED,
  ...over,
});

const entry = (over: Partial<ChangelogEntry>): ChangelogEntry => ({
  id: "changelog_1",
  title: "Version 0.2.0",
  content: "Fixed",
  publishedAt: null,
  ...over,
});

function fake(releases: unknown[], entries: ChangelogEntry[] = []) {
  const published: Record<string, unknown>[] = [];
  const marks: [string, string][] = [];
  let listed = 0;
  const api = {
    changelog: async () => {
      listed++;
      return entries;
    },
    publish: async (created: Record<string, unknown>) => {
      published.push(created);
      return { id: "changelog_2" };
    },
  } as unknown as Quackback;
  const run: Run = async (args, input) => {
    if (args[0] === "-X") {
      marks.push([args[2] ?? "", JSON.parse(input ?? "{}").body]);
      return { code: 0, out: "", err: "" };
    }
    const path = args[0] as string;
    const answer = path.includes("/releases?")
      ? releases
      : path.includes("/milestones?")
        ? [{ number: 4, title: "0.2.0" }]
        : [
            { body: "<!-- roadmap-post: post_a -->", labels: [] },
            { body: null, labels: [] },
            { body: "<!-- roadmap-post: post_b -->", labels: [{ name: "security" }] },
          ];
    return { code: 0, out: JSON.stringify(answer), err: "" };
  };
  return { api, github: github("owner/app", run), published, marks, listed: () => listed };
}

const sync = async (world: ReturnType<typeof fake>) => {
  await syncChangelog(world.api, world.github);
  return world;
};

describe("changelog", () => {
  test("publishes a new release without emojis and marks it, leaving its notes as they are", async () => {
    const world = await sync(fake([release()]));
    expect(world.published).toEqual([
      {
        title: "Version 0.2.0",
        content: "Night at last.\n\n## Fixed\n\n- Sync",
        publishedAt: PUBLISHED,
        notify: true,
        linkedPostIds: ["post_a"],
      },
    ]);
    expect(world.marks).toEqual([
      ["repos/owner/app/releases/1", `${NOTES}\n\n<!-- changelog: changelog_2 -->`],
    ]);
  });

  test("uses an entry left behind, and does not announce an old release", async () => {
    const left = await sync(fake([release()], [entry({ publishedAt: STORED })]));
    expect(left.published).toEqual([]);
    expect(left.marks[0]?.[1]).toEndWith("<!-- changelog: changelog_1 -->");
    const old = release({
      tag_name: "v9.0.0",
      name: "🚀 Big one",
      body: null,
      published_at: "2026-01-01T00:00:00Z",
    });
    expect((await sync(fake([old]))).published).toEqual([
      {
        title: "Big one",
        content: "Big one",
        publishedAt: "2026-01-01T00:00:00Z",
        notify: false,
        linkedPostIds: [],
      },
    ]);
  });

  test("leaves a person's entry or draft of the same name alone", async () => {
    for (const publishedAt of [null, "2026-01-01T00:00:00.000Z"]) {
      const world = await sync(fake([release()], [entry({ publishedAt })]));
      expect(world.published).toHaveLength(1);
      expect(world.marks[0]?.[1]).toEndWith("<!-- changelog: changelog_2 -->");
    }
  });

  test("leaves marked and draft releases alone, without asking the portal", async () => {
    const marked = release({ body: `${NOTES}\n\n<!-- changelog: changelog_1 -->` });
    const world = await sync(fake([marked, release({ draft: true })]));
    expect([world.published, world.marks, world.listed()]).toEqual([[], [], 0]);
  });

  test("keeps hidden comments and mentions out, and the notes short enough to mark", async () => {
    const hostile = `New<!-- changelog: --> words @octocat ${"x".repeat(130_000)}`;
    const world = await sync(fake([release({ body: hostile })]));
    expect(world.published[0]?.content).toStartWith("New words @\u200boctocat x");
    expect(world.marks[0]?.[1].length).toBeLessThanOrEqual(125_000);
    expect(world.marks[0]?.[1]).toEndWith("<!-- changelog: changelog_2 -->");
    const long = await sync(fake([release({ body: "x".repeat(124_000) })]));
    expect(long.marks[0]?.[1]).toStartWith(`${"x".repeat(124_000)}\n\n<!--`);
  });

  test("takes only the part for users, or all notes without it", () => {
    expect(changelogText(NOTES)).toBe("Night at last.\n\n## Fixed\n\n- Sync");
    expect(changelogText("## ⚠️ Hi 👩‍💻👍🏽 there © 2026 (#12)")).toBe("## Hi there © 2026");
  });
});
