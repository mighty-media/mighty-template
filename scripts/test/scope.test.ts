import { describe, expect, test } from "bun:test";
import { github, type Run } from "../lib/github.ts";
import { EVERYTHING, lastGreen, scopeFor, scopeOf, scopeOutput } from "../lib/scope.ts";

const NOTHING = { containers: false, native: false, web: false, apps: false };

describe("scope", () => {
  test("leaves the slow checks out for texts, specs and the pipeline's own scripts", () => {
    expect(
      scopeOf([
        "README.md",
        "specs/0046-faster-checks.md",
        ".github/workflows/review.yml",
        ".github/review/rules.md",
        "scripts/lib/board.ts",
        "scripts/test/board.test.ts",
        ".github/workflows/sync.yml",
        ".github/rulesets/main-owners.json",
        ".github/stores/Gemfile.lock",
        "scripts/sync.ts",
        "scripts/lib/sync.ts",
      ]),
    ).toEqual(NOTHING);
  });

  test("runs for each part what can reach it", () => {
    expect(scopeOf(["apps/app/src/routes/index.tsx"])).toEqual({
      ...NOTHING,
      containers: true,
      web: true,
    });
    expect(scopeOf(["apps/website/content/docs/index.mdx"])).toEqual({
      ...NOTHING,
      containers: true,
    });
    expect(scopeOf(["functions/api/src/main.rs"])).toEqual({
      ...NOTHING,
      containers: true,
      web: true,
    });
    expect(scopeOf(["apps/app/src-tauri/src/lib.rs"])).toEqual({
      ...NOTHING,
      native: true,
      apps: true,
    });
    expect(scopeOf(["messages/de.json", "project.inlang/settings.json"])).toEqual({
      ...NOTHING,
      containers: true,
      web: true,
    });
    expect(scopeOf(["apps/app/live/mobile/start.yaml"])).toEqual({ ...NOTHING, apps: true });
    expect(scopeOf(["packages/data/src/sync.ts"])).toEqual({
      ...NOTHING,
      containers: true,
      web: true,
      apps: true,
    });
    expect(scopeOf(["scripts/lighthouse.ts"])).toEqual({ ...NOTHING, containers: true });
    expect(scopeOf([".github/workflows/live.yml"])).toEqual({ ...NOTHING, web: true, apps: true });
    expect(scopeOf([".github/workflows/ci.yml"])).toEqual({
      ...NOTHING,
      containers: true,
      native: true,
    });
  });

  test("runs everything for what it does not know", () => {
    expect(scopeOf(["packages/maps/src/index.ts"])).toEqual({
      ...NOTHING,
      containers: true,
      web: true,
      apps: true,
    });
    expect(scopeOf(["bun.lock"])).toEqual({ ...NOTHING, containers: true, web: true, apps: true });
    expect(scopeOf(["scripts/lib/scope.ts"])).toEqual(EVERYTHING);
  });
});

interface World {
  released?: boolean;
  files?: { filename: string; previous_filename?: string }[];
  /** Live test state per commit, newest first. */
  statuses?: Record<string, string>;
}

function fake({ released = true, files = [], statuses = {} }: World) {
  const asked: string[] = [];
  const run: Run = async (args) => {
    const path = args[0] as string;
    asked.push(path);
    const ok = (data: unknown) => ({ code: 0, out: JSON.stringify(data), err: "" });
    if (path.includes("releases/tags/"))
      return released ? ok({}) : { code: 1, out: "", err: "HTTP 404" };
    if (path.includes("/pulls/")) return ok(files);
    if (path.includes("/compare/")) return ok({ files });
    if (path.includes("/statuses")) {
      const sha = /commits\/(\w+)\//.exec(path)?.[1] ?? "";
      const state = statuses[sha];
      return ok(
        state
          ? [
              { context: "live-tests", state },
              { context: "live-tests", state: "x" },
            ]
          : [],
      );
    }
    return ok(Object.keys(statuses).map((sha) => ({ sha })));
  };
  return { api: github("owner/app", run), asked };
}

const change = { version: "0.1.0", sha: "head", pull: null, since: "" };

describe("changed files", () => {
  test("runs everything before a release and when the changes are unknown", async () => {
    const unreleased = fake({ released: false, files: [{ filename: "README.md" }] });
    expect(await scopeFor(unreleased.api, { ...change, pull: 3 })).toEqual(EVERYTHING);
    expect(await scopeFor(fake({}).api, change)).toEqual(EVERYTHING);
    expect(await scopeFor(fake({}).api, { ...change, since: "000000" })).toEqual(EVERYTHING);
    const huge = fake({ files: Array.from({ length: 300 }, () => ({ filename: "README.md" })) });
    expect(await scopeFor(huge.api, { ...change, since: "abc" })).toEqual(EVERYTHING);
  });

  test("looks at the pull request, with the old names of moved files", async () => {
    const moved = { filename: "specs/a.md", previous_filename: "apps/app/src-tauri/a.rs" };
    const scope = await scopeFor(fake({ files: [moved] }).api, { ...change, pull: 3 });
    expect(scope.native).toBe(true);
  });

  test("compares a push with the commit before, or with the last green live tests", async () => {
    const before = fake({ files: [{ filename: "README.md" }] });
    expect(await scopeFor(before.api, { ...change, since: "abc" })).toEqual(NOTHING);
    expect(before.asked.at(-1)).toBe("repos/owner/app/compare/abc...head");
    const world = fake({
      files: [],
      statuses: { head: "pending", two: "failure", one: "success" },
    });
    expect(await lastGreen(world.api, "head")).toBe("one");
    expect(await scopeFor(world.api, { ...change, since: "green" })).toEqual(NOTHING);
    expect(await lastGreen(fake({ statuses: { head: "error" } }).api, "head")).toBeNull();
  });

  test("writes one output per part", () => {
    expect(scopeOutput({ ...NOTHING, web: true })).toBe(
      "containers=false\nnative=false\nweb=true\napps=false\n",
    );
  });
});
