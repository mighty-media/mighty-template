/**
 * Keeps the public roadmap in Quackback in step with the issues labelled `roadmap`, and brings
 * feedback the team planned over to GitHub. Both sides hold the link (a marker in the issue, the
 * issue's address in the post), so a run that repeats or breaks off never makes duplicates.
 *
 * Quackback's own GitHub integration knows only open and closed, so this uses its REST API to
 * carry every stage. Do not let both create issues from the same board.
 */
import type { GitHub } from "./github.ts";
import type { Issue } from "./issues.ts";
import { type Column, columnOf, labelOf } from "./stages.ts";

export interface RoadmapSettings {
  readonly url: string;
  readonly key: string;
  /** Slug of the Quackback board that takes feature requests. */
  readonly board: string;
}

export type PostStatus = "planned" | "in_progress" | "complete" | "closed";

export interface Post {
  readonly id: string;
  readonly content: string;
  readonly title: string;
  readonly statusId: string | null;
}

/** At most this many issues from feedback in one run, so that a mistake cannot flood GitHub. */
export const MAX_NEW_ISSUES = 5;
const MAX_QUOTE = 2000;
const MAX_TITLE = 200;
const MARKER = /<!-- roadmap-post: (post_[0-9a-z]+) -->/;
const BUILDING: readonly Column[] = ["In progress", "In review", "On dev"];

export function roadmapSettings(env: Record<string, string | undefined>): RoadmapSettings | null {
  const { QUACKBACK_URL: url, QUACKBACK_API_KEY: key, QUACKBACK_BOARD: board } = env;
  if (!url && !key) return null;
  if (!url || !key || !board) {
    throw new Error("The roadmap needs QUACKBACK_URL, QUACKBACK_BOARD and QUACKBACK_API_KEY");
  }
  // The key travels with every request.
  if (!/^https:\/\/|^http:\/\/localhost[:/]/.test(url)) {
    throw new Error("QUACKBACK_URL must use https");
  }
  return { url: url.replace(/\/+$/, ""), key, board };
}

export function postStatus(issue: Issue): PostStatus {
  if (issue.state === "closed") {
    return issue.state_reason === "not_planned" ? "closed" : "complete";
  }
  const column = columnOf(
    issue.labels.map((label) => label.name),
    true,
  );
  return BUILDING.includes(column) ? "in_progress" : "planned";
}

export function quackback(settings: RoadmapSettings, request: typeof fetch = fetch) {
  async function call<T>(method: string, path: string, body?: unknown) {
    const response = await request(`${settings.url}/api/v1/${path}`, {
      method,
      headers: { authorization: `Bearer ${settings.key}`, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`Quackback ${method} ${path}: HTTP ${response.status}`);
    return (await response.json()) as {
      data: T;
      meta?: { pagination?: { cursor: string | null; hasMore: boolean } };
    };
  }

  return {
    statuses: async () => (await call<{ id: string; slug: string }[]>("GET", "statuses")).data,
    boards: async () => (await call<{ id: string; slug: string }[]>("GET", "boards")).data,
    async posts(boardId: string): Promise<Post[]> {
      const posts: Post[] = [];
      let cursor: string | null = null;
      do {
        const after: string = cursor ? `&cursor=${encodeURIComponent(cursor)}` : "";
        const page = await call<Post[]>("GET", `posts?boardId=${boardId}&limit=100${after}`);
        posts.push(...page.data);
        cursor = page.meta?.pagination?.hasMore ? page.meta.pagination.cursor : null;
      } while (cursor);
      return posts;
    },
    create: async (post: { boardId: string; title: string; content: string; statusId: string }) =>
      (await call<{ id: string }>("POST", "posts", post)).data,
    update: async (id: string, change: { statusId?: string; content?: string }) =>
      (await call<unknown>("PATCH", `posts/${id}`, change)).data,
  };
}

export type Quackback = ReturnType<typeof quackback>;

/** The line that marks a post as linked to an issue. */
const progressLine = (url: string) => `Progress on GitHub: ${url}`;

const linkedNumber = (content: string, repo: string): number | undefined => {
  const links = content.matchAll(
    /Progress on GitHub:[^\n]*github\.com\/([\w.-]+\/[\w.-]+)\/issues\/(\d+)/gi,
  );
  const own = [...links].find(([, linked]) => linked?.toLowerCase() === repo.toLowerCase());
  return own === undefined ? undefined : Number(own[2]);
};

/** Text from the public board is data: no hidden comments, no mentions that ping people. */
export const defuse = (text: string): string =>
  text.replace(/<!--[\s\S]*?(-->|$)/g, "").replace(/@(?=[\w-])/g, "@\u200b");

function issueFrom(post: Post, settings: RoadmapSettings) {
  const quote = defuse(post.content)
    .slice(0, MAX_QUOTE)
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
  const address = `${settings.url}/b/${settings.board}/posts/${post.id}`;
  return {
    title: defuse(post.title).slice(0, MAX_TITLE),
    labels: ["roadmap", labelOf("Backlog") as string],
    body: `Planned from [public feedback](${address}).\n\n${quote}\n\n<!-- roadmap-post: ${post.id} -->`,
  };
}

export async function syncRoadmap(
  api: Quackback,
  github: GitHub,
  repo: string,
  settings: RoadmapSettings,
): Promise<void> {
  const statuses = new Map((await api.statuses()).map((status) => [status.slug, status.id]));
  const statusId = (slug: PostStatus) => {
    const id = statuses.get(slug);
    if (!id) throw new Error(`Quackback has no status "${slug}"`);
    return id;
  };
  const board = (await api.boards()).find((candidate) => candidate.slug === settings.board);
  if (!board) throw new Error(`Quackback has no board "${settings.board}"`);
  const posts = await api.posts(board.id);
  const issues = (await github.all<Issue>("issues?labels=roadmap&state=all")).filter(
    (issue) => !issue.pull_request,
  );
  const linked = new Set<string>();

  // GitHub → roadmap
  for (const issue of issues) {
    const wanted = statusId(postStatus(issue));
    const marked = MARKER.exec(issue.body ?? "")?.[1];
    const post = marked
      ? posts.find((candidate) => candidate.id === marked)
      : posts.find((candidate) => linkedNumber(candidate.content, repo) === issue.number);
    if (marked) {
      linked.add(marked);
      // A post that was deleted or merged in Quackback is left alone.
      if (post && post.statusId !== wanted) await api.update(marked, { statusId: wanted });
      continue;
    }
    const id =
      post?.id ??
      (
        await api.create({
          boardId: board.id,
          title: issue.title,
          content: progressLine(issue.html_url),
          statusId: wanted,
        })
      ).id;
    linked.add(id);
    const link = `Public roadmap: ${settings.url}/b/${settings.board}/posts/${id}`;
    await github.send("PATCH", `issues/${issue.number}`, {
      body: `${issue.body ?? ""}\n\n${link}\n<!-- roadmap-post: ${id} -->`,
    });
  }

  // Roadmap → GitHub: what the team marked as planned becomes an issue.
  const planned = statusId("planned");
  const wanted = posts.filter(
    (post) =>
      post.statusId === planned &&
      !linked.has(post.id) &&
      linkedNumber(post.content, repo) === undefined,
  );
  for (const post of wanted.slice(0, MAX_NEW_ISSUES)) {
    const issue = await github.send<{ html_url: string }>(
      "POST",
      "issues",
      issueFrom(post, settings),
    );
    await api.update(post.id, { content: `${post.content}\n\n${progressLine(issue.html_url)}` });
  }
}
