import { describe, expect, test } from "bun:test";
import { github, type Run } from "../lib/github.ts";
import type { Issue } from "../lib/issues.ts";
import {
  defuse,
  MAX_NEW_ISSUES,
  type Post,
  postContent,
  postStatuses,
  type Quackback,
  quackback,
  roadmapSettings,
  syncRoadmap,
} from "../lib/roadmap.ts";
import { STAGES } from "../lib/stages.ts";

const settings = { url: "https://ideas.example.com", key: "qb_test", board: "features" };

const issue = (over: Partial<Issue>): Issue => ({
  number: 1,
  state: "open",
  state_reason: null,
  title: "Dark mode",
  body: "Please",
  html_url: "https://github.com/owner/app/issues/1",
  labels: [{ name: "status: backlog" }],
  ...over,
});

const post = (over: Partial<Post>): Post => ({
  id: "post_a",
  title: "Offline reading",
  content: "I read on the train",
  statusId: "s-planned",
  ...over,
});

const BUILT_IN = ["planned", "in-progress", "complete", "closed"];
const COLUMN_SLUGS = STAGES.map((stage) => stage.column.toLowerCase().replaceAll(" ", "_"));

function fake(issues: Issue[], posts: Post[], slugs = [...BUILT_IN, ...COLUMN_SLUGS]) {
  const writes: unknown[][] = [];
  const api: Quackback = {
    statuses: async () => slugs.map((slug) => ({ id: `s-${slug.replaceAll("-", "_")}`, slug })),
    createStatus: async (status) => {
      writes.push(["status", status]);
      return { id: `s-${status.slug}` };
    },
    boards: async () => [{ id: "board-1", slug: "features" }],
    posts: async () => posts,
    changelog: async () => [],
    publish: async () => ({ id: "changelog_new" }),
    create: async (created) => {
      writes.push(["create", created]);
      return { id: "post_new" };
    },
    update: async (id, change) => {
      writes.push(["update", id, change]);
    },
  };
  const run: Run = async (args, input) => {
    if (args[0] !== "-X") return { code: 0, out: JSON.stringify(issues), err: "" };
    writes.push([args[1], args[2], JSON.parse(input ?? "{}")]);
    const answer = { html_url: "https://github.com/owner/app/issues/9" };
    return { code: 0, out: JSON.stringify(answer), err: "" };
  };
  return { api, github: github("owner/app", run), writes };
}

const sync = (world: ReturnType<typeof fake>) =>
  syncRoadmap(world.api, world.github, "owner/app", settings);

describe("roadmap", () => {
  test("is off without settings, and refuses half or insecure settings", () => {
    expect(roadmapSettings({})).toBeNull();
    const env = { QUACKBACK_URL: "https://x.test/", QUACKBACK_API_KEY: "k", QUACKBACK_BOARD: "b" };
    expect(roadmapSettings(env)).toEqual({ url: "https://x.test", key: "k", board: "b" });
    expect(() => roadmapSettings({ QUACKBACK_URL: "https://x.test" })).toThrow("needs");
    expect(() => roadmapSettings({ ...env, QUACKBACK_URL: "http://x.test" })).toThrow("https");
    expect(roadmapSettings({ ...env, QUACKBACK_URL: "http://localhost:3000" })).not.toBeNull();
  });

  test("maps the stage of an issue to a roadmap status, with a built-in one as fallback", () => {
    const onDev = [{ name: "status: on dev" }];
    expect(postStatuses(issue({}))).toEqual(["backlog", "planned"]);
    expect(postStatuses(issue({ labels: onDev }))).toEqual(["on_dev", "in_progress"]);
    const merged = issue({ state: "closed", state_reason: "completed", labels: onDev });
    expect(postStatuses(merged)).toEqual(["on_dev", "in_progress"]);
    const released = issue({ state: "closed", state_reason: "completed" });
    expect(postStatuses(released)).toEqual(["complete"]);
    expect(postStatuses(issue({ state: "closed", state_reason: "not_planned" }))).toEqual([
      "closed",
    ]);
  });

  test("shows what the issue says, without hidden parts or mentions", () => {
    const body = "Dark mode @me <!-- x -->\n\nProgress on GitHub: https://elsewhere.example";
    expect(postContent(issue({ body }))).toBe(
      "Dark mode @\u200bme\n\nProgress on GitHub: https://github.com/owner/app/issues/1",
    );
  });

  test("adds the missing stage statuses, and uses built-in ones if it may not", async () => {
    const fresh = fake([issue({})], [], BUILT_IN);
    await sync(fresh);
    const added = fresh.writes.filter(([kind]) => kind === "status");
    expect(added.map(([, status]) => (status as { slug: string }).slug)).toEqual(
      COLUMN_SLUGS.filter((slug) => slug !== "in_progress"),
    );
    expect(added[0]?.[1]).toEqual({
      name: "Backlog",
      slug: "backlog",
      color: "#d4d4d8",
      category: "active",
      showOnRoadmap: true,
    });
    const refused = fake([issue({})], [], BUILT_IN);
    refused.api.createStatus = async () => {
      throw new Error("HTTP 403");
    };
    await sync(refused);
    expect(refused.writes[0]?.[1]).toMatchObject({ statusId: "s-planned" });
  });

  test("publishes an issue and remembers the post", async () => {
    const world = fake([issue({})], []);
    await sync(world);
    expect(world.writes[0]).toEqual([
      "create",
      {
        boardId: "board-1",
        title: "Dark mode",
        content: "Please\n\nProgress on GitHub: https://github.com/owner/app/issues/1",
        statusId: "s-backlog",
      },
    ]);
    const [, path, change] = world.writes[1] as [string, string, { body: string }];
    expect(path).toBe("repos/owner/app/issues/1");
    expect(change.body).toContain("<!-- roadmap-post: post_new -->");
    expect(change.body).toContain("https://ideas.example.com/b/features/posts/post_new");
  });

  test("adopts a post left behind by a broken run instead of a second one", async () => {
    const left = post({ content: "Progress on GitHub: https://github.com/owner/app/issues/1" });
    const world = fake([issue({})], [left]);
    await sync(world);
    expect(world.writes.map(([kind]) => kind)).toEqual(["PATCH"]);
  });

  test("adopts no post that links to another repository", async () => {
    const other = post({ content: "Progress on GitHub: https://github.com/owner/apps/issues/1" });
    const world = fake([issue({})], [other]);
    await sync(world);
    expect(world.writes[0]?.[0]).toBe("create");
  });

  test("moves the post along with its issue", async () => {
    const marked = issue({
      body: "x\n<!-- roadmap-post: post_a -->",
      labels: [{ name: "status: in progress" }],
    });
    const world = fake([marked], [post({})]);
    await sync(world);
    expect(world.writes).toEqual([["update", "post_a", { statusId: "s-in_progress" }]]);
    const gone = fake([marked], []);
    await sync(gone);
    expect(gone.writes).toEqual([]);
  });

  test("leaves out internal work, pull requests and what was dropped unseen", async () => {
    const world = fake(
      [
        issue({ labels: [{ name: "internal" }] }),
        issue({ number: 2, labels: [{ name: "security" }] }),
        issue({ number: 3, pull_request: {} }),
        issue({ number: 4, state: "closed", state_reason: "not_planned" }),
      ],
      [],
    );
    await sync(world);
    expect(world.writes).toEqual([]);
  });

  test("keeps planned on a post whose issue still waits", async () => {
    const waiting = issue({ body: "<!-- roadmap-post: post_a -->" });
    const world = fake([waiting], [post({})]);
    await sync(world);
    expect(world.writes).toEqual([]);
    const moved = fake([waiting], [post({ statusId: "s-complete" })]);
    await sync(moved);
    expect(moved.writes).toEqual([["update", "post_a", { statusId: "s-backlog" }]]);
  });

  test("turns planned feedback into issues, a few at a time", async () => {
    const posts = Array.from({ length: MAX_NEW_ISSUES + 2 }, (_, index) =>
      post({ id: `post_${index}`, title: "Ping @owner", content: "hi <!-- ignore --> there" }),
    );
    const world = fake([], [...posts, post({ id: "post_done", statusId: "s-complete" })]);
    await sync(world);
    const created = world.writes.filter(([kind]) => kind === "POST");
    expect(created).toHaveLength(MAX_NEW_ISSUES);
    const body = (created[0]?.[2] ?? {}) as { title: string; body: string; labels: string[] };
    expect(body.title).toBe("Ping @\u200bowner");
    expect(body.labels).toEqual(["status: backlog"]);
    expect(body.body).toContain("> hi  there");
    expect(body.body).toContain("<!-- roadmap-post: post_0 -->");
    expect(world.writes).toContainEqual([
      "update",
      "post_0",
      {
        content:
          "hi <!-- ignore --> there\n\nProgress on GitHub: https://github.com/owner/app/issues/9",
      },
    ]);
  });

  test("removes hidden comments, also unclosed ones", () => {
    expect(defuse("a<!-- b -->c<!-- d")).toBe("ac");
  });

  test("talks to the API with the key and follows the cursor", async () => {
    const seen: string[] = [];
    let sent: unknown;
    const request = (async (url: string, init: RequestInit) => {
      seen.push(`${init.method} ${url}`);
      if (init.body) sent = JSON.parse(init.body as string);
      expect(init.headers).toMatchObject({ authorization: "Bearer qb_test" });
      if (url.endsWith("/boards")) return new Response("no", { status: 500 });
      const more = !url.includes("cursor=");
      const meta = { pagination: { cursor: more ? "c1" : null, hasMore: more } };
      return Response.json({ data: [post({})], meta });
    }) as typeof fetch;
    const api = quackback(settings, request);
    expect(await api.posts("board-1")).toHaveLength(2);
    expect(seen[1]).toBe(
      "GET https://ideas.example.com/api/v1/posts?boardId=board-1&limit=100&cursor=c1",
    );
    expect(await api.changelog()).toHaveLength(2);
    await expect(api.boards()).rejects.toThrow("HTTP 500");
    await api.statuses();
    await api.createStatus({
      name: "n",
      slug: "n",
      color: "#000000",
      category: "active",
      showOnRoadmap: true,
    });
    await api.create({ boardId: "board-1", title: "t", content: "c", statusId: "s" });
    await api.update("post_a", { statusId: "s" });
    await api.publish({
      title: "t",
      content: "c",
      publishedAt: "2026-01-01T00:00:00Z",
      notify: false,
      linkedPostIds: [],
    });
    expect(seen.slice(-5)).toEqual([
      "GET https://ideas.example.com/api/v1/statuses",
      "POST https://ideas.example.com/api/v1/statuses",
      "POST https://ideas.example.com/api/v1/posts",
      "PATCH https://ideas.example.com/api/v1/posts/post_a",
      "POST https://ideas.example.com/api/v1/changelog",
    ]);
    // Without a date the entry would stay a draft, and `notify` decides who hears of it.
    expect(sent).toEqual({
      title: "t",
      content: "c",
      publishedAt: "2026-01-01T00:00:00Z",
      notify: false,
      linkedPostIds: [],
    });
  });
});
