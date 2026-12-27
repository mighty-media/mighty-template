import { describe, expect, test } from "bun:test";
import { type Answer, github, type Run } from "../lib/github.ts";
import type { Issue } from "../lib/issues.ts";
import {
  draftRelease,
  publishRelease,
  type Release,
  releaseNotes,
  releaseOutput,
} from "../lib/release.ts";

const issue = (title: string, over: Partial<Issue> = {}): Issue => ({
  number: 1,
  state: "closed",
  state_reason: "completed",
  title,
  body: null,
  html_url: "https://github.com/owner/app/issues/1",
  labels: [],
  ...over,
});

interface Options {
  released?: boolean;
  issues?: Issue[];
  open?: number;
  broken?: boolean;
  story?: string | null;
  latest?: string;
  draft?: boolean;
  closed?: boolean;
  /** The notes and the files of the draft. */
  notes?: string;
  files?: string[];
}

function fake({
  released = false,
  issues = [],
  open = 0,
  broken = false,
  story = null,
  latest,
  draft = false,
  closed = false,
  notes = "",
  files = [],
}: Options = {}) {
  const writes: { call: string; body: Record<string, unknown> }[] = [];
  const answer = (path: string): Answer => {
    const ok = (data: unknown) => ({ code: 0, out: JSON.stringify(data), err: "" });
    const missing = { code: 1, out: "", err: broken ? "HTTP 500" : "HTTP 404" };
    if (path.includes("releases/tags/")) return released ? ok({}) : missing;
    if (path.includes("releases/latest")) return latest ? ok({ tag_name: latest }) : missing;
    if (path.includes("/releases?")) {
      const assets = files.map((name) => ({ name }));
      return ok(draft ? [{ id: 7, tag_name: "v0.2.0", draft: true, body: notes, assets }] : []);
    }
    if (path.includes("/milestones?")) {
      const state = closed ? "closed" : "open";
      return ok([{ number: 4, title: "0.2.0", state, open_issues: open, description: story }]);
    }
    return ok(issues);
  };
  const run: Run = async (args, input) => {
    if (args[0] !== "-X") return answer(args[0] as string);
    writes.push({ call: `${args[1]} ${args[2]}`, body: JSON.parse(input ?? "{}") });
    return { code: 0, out: "", err: "" };
  };
  return { api: github("owner/app", run), writes };
}

const facts = (issues: Issue[], over: Partial<Release> = {}): Release => ({
  repo: "owner/app",
  version: "0.2.0",
  story: "",
  issues,
  previous: "v0.1.0",
  ...over,
});

describe("release", () => {
  test("writes notes for people, without internal work or dropped ideas", () => {
    const notes = releaseNotes(
      facts(
        [
          issue("Dark mode", { number: 2 }),
          issue("Crash when @all offline", { number: 3, labels: [{ name: "bug" }] }),
          issue("Explain sync", { number: 4, labels: [{ name: "documentation" }] }),
          issue("Tidy up", { labels: [{ name: "internal" }] }),
          issue("Not now", { state_reason: "not_planned" }),
          issue("A pull request", { pull_request: {} }),
        ],
        { story: "A quiet release.<!-- hidden -->\n\n---\nScope: team only" },
      ),
    );
    expect(notes).toStartWith("🎉 **Version 0.2.0 is here!**\n\n<!-- portal-start -->");
    expect(notes).toContain(
      [
        "A quiet release.",
        "## ✨ New and better",
        "- Dark mode (#2)",
        "## 🐛 Fixed",
        "- Crash when @\u200ball offline (#3)",
        "## 📚 Documentation",
        "- Explain sync (#4)",
        "<!-- portal-end -->",
      ].join("\n\n"),
    );
    expect(notes).toContain(
      "[All changes since v0.1.0](https://github.com/owner/app/compare/v0.1.0...v0.2.0)",
    );
    expect(notes).toContain("blob/v0.2.0/apps/website/content/docs/self-hosting.mdx");
    expect(notes).toContain("blob/v0.2.0/apps/website/content/docs/native.mdx");
    expect(notes).not.toContain("Tidy up");
    expect(notes).not.toContain("hidden");
    expect(notes).not.toContain("team only");
    expect(releaseNotes(facts([issue("Dark mode")], { previous: null }))).not.toContain("compare");
    expect(releaseNotes(facts([issue("Tidy up", { labels: [{ name: "internal" }] })]))).toContain(
      "<!-- portal-start -->\n\nSmall improvements and fixes behind the scenes.\n\n<!-- portal-end -->",
    );
  });

  test("keeps titles from turning into links, pictures or tags", () => {
    const notes = releaseNotes(facts([issue("![x](https://example.com/p.png) <img> a\\")]));
    expect(notes).toContain("- !\\[x\\](https://example.com/p.png) \\<img> a\\\\ (#1)");
    expect(notes).not.toContain("![x]");
  });

  test("drafts a release with its notes and closes nothing yet", async () => {
    const { api, writes } = fake({
      issues: [issue("Dark mode")],
      story: "Night at last.",
      latest: "v0.1.0",
    });
    expect(await draftRelease(api, "0.2.0", "abc")).toBe("drafted");
    expect(writes).toEqual([
      {
        call: "POST repos/owner/app/releases",
        body: {
          tag_name: "v0.2.0",
          target_commitish: "abc",
          name: "Version 0.2.0",
          body: releaseNotes(facts([issue("Dark mode")], { story: "Night at last." })),
          draft: true,
        },
      },
    ]);
  });

  test("brings the draft of a failed run up to date instead of making a second one", async () => {
    const { api, writes } = fake({ draft: true });
    await draftRelease(api, "0.2.0", "def");
    expect(writes.map((write) => write.call)).toEqual(["PATCH repos/owner/app/releases/7"]);
    // Still a draft: nothing is public before it is tested.
    expect(writes[0]?.body).toMatchObject({
      draft: true,
      tag_name: "v0.2.0",
      target_commitish: "def",
    });
  });

  test("publishes the draft and closes the finished milestone", async () => {
    const { api, writes } = fake({ draft: true });
    await publishRelease(api, "0.2.0");
    expect(writes).toEqual([
      { call: "PATCH repos/owner/app/releases/7", body: { draft: false, make_latest: "true" } },
      { call: "PATCH repos/owner/app/milestones/4", body: { state: "closed" } },
    ]);
    const unfinished = fake({ draft: true, open: 1 });
    await publishRelease(unfinished.api, "0.2.0");
    expect(unfinished.writes).toHaveLength(1);
    await expect(publishRelease(fake().api, "0.2.0")).rejects.toThrow("no draft");
  });

  test("offers an Android app only when the published release holds one", async () => {
    const notes = releaseNotes(facts([issue("Dark mode")]));
    const published = async (files: string[]) => {
      const { api, writes } = fake({ draft: true, notes, files });
      await publishRelease(api, "0.2.0");
      return writes[0]?.body.body ?? notes;
    };
    expect(await published(["app-0.2.0-android-universal.apk"])).toBe(notes);
    const without = await published(["app-0.2.0-windows-x64-setup.exe", "SHA256SUMS"]);
    expect(without).toContain("Apps for Linux, Windows and macOS are under **Assets** below.");
    expect(without).not.toContain("Android");
  });

  test("writes the notes itself without a milestone", async () => {
    const bare = fake();
    await draftRelease(bare.api, "0.3.0", "abc");
    // GitHub's own notes would list every pull request, hidden work included.
    expect(bare.writes[0]?.body.generate_release_notes).toBeUndefined();
    expect(bare.writes[0]?.body.body).toContain("behind the scenes");
  });

  test("a second try still closes the milestone of a release that is already public", async () => {
    const { api, writes } = fake({ released: true });
    await publishRelease(api, "0.2.0");
    expect(writes).toEqual([
      { call: "PATCH repos/owner/app/milestones/4", body: { state: "closed" } },
    ]);
  });

  test("changes nothing for a released version, and stops on a bad one or a broken API", async () => {
    const done = fake({ released: true, closed: true });
    expect(await draftRelease(done.api, "0.2.0", "abc")).toBe("exists");
    await publishRelease(done.api, "0.2.0");
    expect(done.writes).toEqual([]);
    await expect(draftRelease(done.api, "next", "abc")).rejects.toThrow("not x.y.z");
    await expect(draftRelease(fake({ broken: true }).api, "0.2.0", "a")).rejects.toThrow("500");
  });
});

test("only a new release names its version for the builds", () => {
  expect(releaseOutput("drafted", "0.2.0")).toBe("version=0.2.0\n");
  expect(releaseOutput("exists", "0.2.0")).toBe("");
});
