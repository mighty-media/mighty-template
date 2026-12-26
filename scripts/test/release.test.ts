import { describe, expect, test } from "bun:test";
import { github, type Run } from "../lib/github.ts";
import type { Issue } from "../lib/issues.ts";
import { publishRelease, releaseNotes, releaseOutput } from "../lib/release.ts";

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
}

function fake({ released = false, issues = [], open = 0, broken = false }: Options = {}) {
  const writes: { call: string; body: Record<string, unknown> }[] = [];
  const run: Run = async (args, input) => {
    if (args[0] === "-X") {
      writes.push({ call: `${args[1]} ${args[2]}`, body: JSON.parse(input ?? "{}") });
      return { code: 0, out: "", err: "" };
    }
    const path = args[0] as string;
    if (path.includes("releases/tags/")) {
      if (released) return { code: 0, out: "{}", err: "" };
      return { code: 1, out: "", err: broken ? "HTTP 500" : "HTTP 404" };
    }
    const answer = path.includes("/milestones?")
      ? [{ number: 4, title: "0.2.0", open_issues: open }]
      : issues;
    return { code: 0, out: JSON.stringify(answer), err: "" };
  };
  return { api: github("owner/app", run), writes };
}

describe("release", () => {
  test("writes notes for people, without internal work or dropped ideas", () => {
    const notes = releaseNotes([
      issue("Dark mode"),
      issue("Crash when @all offline", { labels: [{ name: "bug" }] }),
      issue("Tidy up", { labels: [{ name: "internal" }] }),
      issue("Not now", { state_reason: "not_planned" }),
      issue("A pull request", { pull_request: {} }),
    ]);
    expect(notes).toBe(
      "## New and better\n\n- Dark mode\n\n## Fixed\n\n- Crash when @\u200ball offline",
    );
    expect(releaseNotes([])).toBe("");
  });

  test("publishes a release with its notes and closes the finished milestone", async () => {
    const { api, writes } = fake({ issues: [issue("Dark mode")] });
    expect(await publishRelease(api, "0.2.0", "abc")).toBe("published");
    expect(writes).toEqual([
      {
        call: "POST repos/owner/app/releases",
        body: {
          tag_name: "v0.2.0",
          target_commitish: "abc",
          name: "Version 0.2.0",
          body: "## New and better\n\n- Dark mode",
        },
      },
      { call: "PATCH repos/owner/app/milestones/4", body: { state: "closed" } },
    ]);
  });

  test("lets GitHub write the notes without a milestone, and keeps an unfinished one", async () => {
    const bare = fake();
    await publishRelease(bare.api, "0.3.0", "abc");
    expect(bare.writes[0]?.body.generate_release_notes).toBe(true);
    expect(bare.writes).toHaveLength(1);
    const unfinished = fake({ open: 1 });
    await publishRelease(unfinished.api, "0.2.0", "abc");
    expect(unfinished.writes).toHaveLength(1);
  });

  test("changes nothing for a released version, and stops on a bad one or a broken API", async () => {
    const done = fake({ released: true });
    expect(await publishRelease(done.api, "0.2.0", "abc")).toBe("exists");
    expect(done.writes).toEqual([]);
    await expect(publishRelease(done.api, "next", "abc")).rejects.toThrow("not x.y.z");
    await expect(publishRelease(fake({ broken: true }).api, "0.2.0", "a")).rejects.toThrow("500");
  });
});

test("only a new release names its version for the images", () => {
  expect(releaseOutput("published", "0.2.0")).toBe("version=0.2.0\n");
  expect(releaseOutput("exists", "0.2.0")).toBe("");
});
