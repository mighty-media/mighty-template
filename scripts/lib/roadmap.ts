/**
 * Keeps the public roadmap in Quackback in step with the issues, so that people without GitHub see
 * the same board, and brings feedback the team planned over to GitHub. Both sides hold the link (a
 * marker in the issue, the issue's address in the post), so a run that repeats or breaks off never
 * makes duplicates.
 *
 * Quackback's own GitHub integration knows only open and closed, so this uses its REST API to
 * carry every stage. Do not let both create issues from the same board.
 */
import type { GitHub } from "./github.ts";
import type { Issue } from "./issues.ts";
import { type Column, columnOf, HIDDEN_LABELS, labelOf, STAGES } from "./stages.ts";

export interface RoadmapSettings {
  readonly url: string;
  readonly key: string;
  /** Slug of the Quackback board that takes feature requests. */
  readonly board: string;
}

export interface NewStatus {
  readonly name: string;
  readonly slug: string;
  readonly color: string;
  readonly category: "active" | "complete" | "closed";
  readonly showOnRoadmap: boolean;
}

export interface ChangelogEntry {
  readonly id: string;
  readonly title: string;
  readonly content: string;
  readonly publishedAt: string | null;
}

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
const slugOf = (column: Column) => column.toLowerCase().replace(/ /g, "_");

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

/**
 * The status slugs that fit an issue, the best first. A Quackback status named like a board column
 * shows the exact stage; otherwise the post gets one of the built-in statuses.
 */
export function postStatuses(issue: Issue): readonly string[] {
  if (issue.state === "closed" && issue.state_reason === "not_planned") return ["closed"];
  const column = columnOf(
    issue.labels.map((label) => label.name),
    issue.state === "open",
  );
  if (column === "Done") return ["complete"];
  return [slugOf(column), BUILDING.includes(column) ? "in_progress" : "planned"];
}

/** What the post says about its issue: the description without hidden parts, then the link. */
export function postContent(issue: Issue): string {
  const description = defuse(issue.body ?? "")
    .replace(/^(Public roadmap|Progress on GitHub):.*$/gm, "")
    .trim()
    .slice(0, MAX_QUOTE);
  return [description, progressLine(issue.html_url)].filter(Boolean).join("\n\n");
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

  async function every<T>(path: string): Promise<T[]> {
    const items: T[] = [];
    let cursor: string | null = null;
    do {
      const after: string = cursor ? `&cursor=${encodeURIComponent(cursor)}` : "";
      const page = await call<T[]>("GET", `${path}${after}`);
      items.push(...page.data);
      cursor = page.meta?.pagination?.hasMore ? page.meta.pagination.cursor : null;
    } while (cursor);
    return items;
  }

  return {
    statuses: async () => (await call<{ id: string; slug: string }[]>("GET", "statuses")).data,
    createStatus: async (status: NewStatus) =>
      (await call<{ id: string }>("POST", "statuses", status)).data,
    boards: async () => (await call<{ id: string; slug: string }[]>("GET", "boards")).data,
    posts: (boardId: string) => every<Post>(`posts?boardId=${boardId}&limit=100`),
    changelog: () => every<ChangelogEntry>("changelog?limit=100"),
    /** Without a publish date it stays a draft until a person publishes it. */
    draft: async (entry: { title: string; content: string; linkedPostIds: readonly string[] }) =>
      (await call<{ id: string }>("POST", "changelog", entry)).data,
    create: async (post: { boardId: string; title: string; content: string; statusId: string }) =>
      (await call<{ id: string }>("POST", "posts", post)).data,
    update: async (id: string, change: { statusId?: string; content?: string }) =>
      (await call<unknown>("PATCH", `posts/${id}`, change)).data,
  };
}

export type Quackback = ReturnType<typeof quackback>;

/** The post an issue is linked with, from the marker the sync writes into it. */
export const linkedPost = (issue: Issue): string | undefined => MARKER.exec(issue.body ?? "")?.[1];

/** The line that marks a post as linked to an issue. */
const progressLine = (url: string) => `Progress on GitHub: ${url}`;

const linkedNumber = (content: string, repo: string): number | undefined => {
  const links = content.matchAll(
    /Progress on GitHub:[^\n]*github\.com\/([\w.-]+\/[\w.-]+)\/issues\/(\d+)/gi,
  );
  const own = [...links].find(([, linked]) => linked?.toLowerCase() === repo.toLowerCase());
  return own === undefined ? undefined : Number(own[2]);
};

/** Comments are hidden text, and one could pose as a marker of this repository. */
export const stripComments = (text: string): string => text.replace(/<!--[\s\S]*?(-->|$)/g, "");

/** Text from the public board is data: no hidden comments, no mentions that ping people. */
export const defuse = (text: string): string =>
  stripComments(text).replace(/@(?=[\w-])/g, "@\u200b");

function issueFrom(post: Post, settings: RoadmapSettings) {
  const quote = defuse(post.content)
    .slice(0, MAX_QUOTE)
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
  const address = `${settings.url}/b/${settings.board}/posts/${post.id}`;
  return {
    title: defuse(post.title).slice(0, MAX_TITLE),
    labels: [labelOf("Backlog") as string],
    body: `Planned from [public feedback](${address}).\n\n${quote}\n\n<!-- roadmap-post: ${post.id} -->`,
  };
}

/** Gives every column a status of its own name, so that the roadmap reads like the board. */
async function addStageStatuses(api: Quackback, statuses: Map<string, string>): Promise<void> {
  for (const { column, color } of STAGES) {
    const slug = slugOf(column);
    if (statuses.has(slug)) continue;
    const status = { name: column, slug, color: `#${color}`, category: "active" as const };
    try {
      const { id } = await api.createStatus({ ...status, showOnRoadmap: true });
      statuses.set(slug, id);
    } catch (error) {
      // A key that may not change settings: the built-in statuses stand in.
      console.log(`::warning::No status "${column}": ${(error as Error).message}`);
    }
  }
}

export async function syncRoadmap(
  api: Quackback,
  github: GitHub,
  repo: string,
  settings: RoadmapSettings,
): Promise<void> {
  const statuses = new Map(
    (await api.statuses()).map((status) => [status.slug.replace(/-/g, "_"), status.id]),
  );
  await addStageStatuses(api, statuses);
  const statusId = (...slugs: readonly string[]) => {
    const id = slugs.map((slug) => statuses.get(slug)).find(Boolean);
    if (!id) throw new Error(`Quackback has no status "${slugs.join('" or "')}"`);
    return id;
  };
  const planned = statusId("planned");
  const board = (await api.boards()).find((candidate) => candidate.slug === settings.board);
  if (!board) throw new Error(`Quackback has no board "${settings.board}"`);
  const posts = await api.posts(board.id);
  const issues = (await github.all<Issue>("issues?state=all")).filter(
    (issue) =>
      !issue.pull_request && !issue.labels.some((label) => HIDDEN_LABELS.includes(label.name)),
  );
  const linked = new Set<string>();

  // GitHub → roadmap
  for (const issue of issues) {
    const stages = postStatuses(issue);
    const wanted = statusId(...stages);
    const marked = linkedPost(issue);
    const post = marked
      ? posts.find((candidate) => candidate.id === marked)
      : posts.find((candidate) => linkedNumber(candidate.content, repo) === issue.number);
    if (marked) {
      linked.add(marked);
      // A post that was deleted or merged in Quackback is left alone. So is "planned" while its
      // issue still waits: the team's decision stays visible until work begins.
      const decided = post?.statusId === planned && stages[0] === "backlog";
      if (post && !decided && post.statusId !== wanted) {
        await api.update(marked, { statusId: wanted });
      }
      continue;
    }
    // Something that was dropped before anyone saw it needs no post.
    if (!post && issue.state_reason === "not_planned") continue;
    const id =
      post?.id ??
      (
        await api.create({
          boardId: board.id,
          title: issue.title,
          content: postContent(issue),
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
