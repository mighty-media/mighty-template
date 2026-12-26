import { describe, expect, test } from "bun:test";
import { github, type Run } from "../lib/github.ts";
import {
  boardNote,
  boardTitle,
  type IssueNode,
  QUERIES,
  syncBoard,
  track,
} from "../lib/project.ts";

const column = (name: string) => ({ id: `option-${name}`, name });
const columns = ["Backlog", "Spec", "Ready", "In review", "Done"].map(column);

const node = (over: Partial<IssueNode>): IssueNode => ({
  id: "I1",
  number: 1,
  state: "OPEN",
  createdAt: "2026-01-01T00:00:00Z",
  closedAt: null,
  labels: { nodes: [{ name: "status: ready" }] },
  timelineItems: {
    nodes: [{ createdAt: "2026-01-02T00:00:00Z", label: { name: "status: ready" } }],
  },
  projectItems: { nodes: [] },
  ...over,
});

const item = (name: string, updatedAt: string) => ({
  nodes: [{ id: "item-1", project: { id: "P1" }, status: { name, updatedAt } }],
});

/** A fake of both `gh` clients: records mutations, answers queries from the given data. */
function fake(options: {
  exists: boolean;
  issues: IssueNode[];
  /** The board is only on the second page of the owner's projects. */
  paged?: boolean;
  /** The token may not link the board to the repository. */
  linkRefused?: boolean;
  /** Projects of the owner besides the board. */
  others?: Record<string, unknown>[];
  /** What the board's README says, and whether it was renamed. */
  board?: { title?: string; readme?: string };
  /** The token may not edit the board's README. */
  noteRefused?: boolean;
}) {
  const calls: { kind: string; input: Record<string, unknown> }[] = [];
  const project = {
    id: "P1",
    number: 7,
    url: "https://github.com/orgs/owner/projects/7",
    title: "app board",
    closed: false,
    readme: null,
    field: { id: "F1", options: columns },
    ...options.board,
  };
  const data = (query: string, variables: Record<string, unknown>) => {
    if (query === QUERIES.find) {
      const last = !options.paged || variables.after === "page-2";
      const nodes = [...(options.others ?? []), ...(options.exists && last ? [project] : [])];
      const projectsV2 = { pageInfo: { hasNextPage: !last, endCursor: "page-2" }, nodes };
      const owner = { id: "O1", login: "owner", __typename: "Organization", projectsV2 };
      return { repository: { id: "R1", visibility: "PUBLIC", owner } };
    }
    if (query === QUERIES.create) return { createProjectV2: { projectV2: project } };
    if (query === QUERIES.columns)
      return { updateProjectV2Field: { projectV2Field: project.field } };
    if (query === QUERIES.issues) {
      const states = variables.states as string[];
      const nodes = options.issues.filter((issue) => states.includes(issue.state));
      return { repository: { issues: { pageInfo: { hasNextPage: false }, nodes } } };
    }
    if (query === QUERIES.add) return { addProjectV2ItemById: { item: { id: "item-new" } } };
    return {};
  };
  const run: Run = async (args, input) => {
    const body = input ? JSON.parse(input) : {};
    if (args[0] === "graphql") {
      const kind = Object.entries(QUERIES).find(([, query]) => query === body.query)?.[0] ?? "?";
      calls.push({ kind, input: body.variables });
      if ((kind === "link" && options.linkRefused) || (kind === "remember" && options.noteRefused))
        return { code: 1, out: "", err: "gh: Resource not accessible by personal access token" };
      return { code: 0, out: JSON.stringify({ data: data(body.query, body.variables) }), err: "" };
    }
    const path = args.find((arg) => arg.includes("/")) as string;
    const method = args[0] === "-X" ? (args[1] as string) : "GET";
    calls.push({ kind: `${method} ${path}`, input: body });
    const number = Number(/issues\/(\d+)/.exec(path)?.[1] ?? 1);
    const issue = { number, state: "open", labels: [{ name: "status: ready" }] };
    return { code: 0, out: method === "GET" ? JSON.stringify(issue) : "", err: "" };
  };
  return { api: github("owner/app", run), calls };
}

describe("project board", () => {
  test("reads labels, the time of the last decision and the card", () => {
    expect(boardTitle("owner/app")).toBe("app board");
    const tracked = track(node({ projectItems: item("Spec", "2026-01-03T00:00:00Z") }), "P1");
    expect(tracked).toEqual({
      labels: ["status: ready"],
      open: true,
      stagedAt: "2026-01-02T00:00:00Z",
      card: { column: "Spec", movedAt: "2026-01-03T00:00:00Z" },
      itemId: "item-1",
    });
    const closed = node({ state: "CLOSED", closedAt: "2026-02-01T00:00:00Z" });
    expect(track(closed, "P1")).toMatchObject({ stagedAt: "2026-02-01T00:00:00Z", card: null });
    const bare = node({ labels: { nodes: [] }, timelineItems: { nodes: [] } });
    expect(track(bare, "P1").stagedAt).toBe("2026-01-01T00:00:00Z");
    const released = { createdAt: "2026-03-01T00:00:00Z", label: { name: "status: on dev" } };
    const after = node({ labels: { nodes: [] }, timelineItems: { nodes: [released] } });
    expect(track(after, "P1").stagedAt).toBe("2026-03-01T00:00:00Z");
  });

  test("creates the board when there is none, with columns, visibility and a board view", async () => {
    const { api, calls } = fake({ exists: false, issues: [node({})] });
    await syncBoard(api, api, "owner/app");
    expect(calls.map((call) => call.kind)).toEqual([
      "find",
      "create",
      "columns",
      "describe",
      "link",
      "POST orgs/owner/projectsV2/7/views",
      "remember",
      "issues",
      "issues",
      "add",
      "move",
    ]);
    // Creating needs rights on the owner's projects only, not on the repository.
    expect(calls.find((call) => call.kind === "create")?.input).toEqual({
      ownerId: "O1",
      title: "app board",
    });
    expect(calls.find((call) => call.kind === "describe")?.input).toMatchObject({ public: true });
    const options = calls.find((call) => call.kind === "columns")?.input.options;
    expect((options as { name: string }[]).map((option) => option.name)).toContain("On dev");
    expect(calls.at(-1)?.input).toMatchObject({ itemId: "item-new", optionId: "option-Ready" });
  });

  test("looks through all projects of the owner, linked to the repository or not", async () => {
    const { api, calls } = fake({ exists: true, paged: true, issues: [] });
    await syncBoard(api, api, "owner/app");
    expect(calls.map((call) => call.kind)).toEqual([
      "find",
      "find",
      "remember",
      "issues",
      "issues",
    ]);
    expect(calls[1]?.input).toMatchObject({ after: "page-2" });
  });

  test("notes the repository on the board it found by name", async () => {
    const { api, calls } = fake({ exists: true, issues: [], board: { readme: "Our board.\n" } });
    await syncBoard(api, api, "owner/app");
    expect(calls.find((call) => call.kind === "remember")?.input).toEqual({
      projectId: "P1",
      readme: `Our board.\n\n${boardNote("owner/app")}`,
    });
  });

  test("finds a renamed board by its note, also before one with the old name", async () => {
    const { api, calls } = fake({
      exists: true,
      issues: [],
      others: [{ id: "P2", title: "app board", closed: false, readme: null }],
      board: { title: "Our plans", readme: boardNote("owner/app") },
    });
    await syncBoard(api, api, "owner/app");
    expect(calls.map((call) => call.kind)).toEqual(["find", "issues", "issues"]);
  });

  test("goes on when the board cannot be noted", async () => {
    const { api, calls } = fake({ exists: true, noteRefused: true, issues: [node({})] });
    await syncBoard(api, api, "owner/app");
    expect(calls.map((call) => call.kind)).toContain("move");
  });

  test("keeps the board in step when the token may not link it to the repository", async () => {
    const { api, calls } = fake({ exists: false, linkRefused: true, issues: [node({})] });
    await syncBoard(api, api, "owner/app");
    expect(calls.map((call) => call.kind)).toContain("move");
  });

  test("follows a card a person moved", async () => {
    const moved = node({ projectItems: item("In review", "2026-01-05T00:00:00Z") });
    const done = node({ number: 2, projectItems: item("Done", "2026-01-05T00:00:00Z") });
    const { api, calls } = fake({ exists: true, issues: [moved, done] });
    await syncBoard(api, api, "owner/app");
    const writes = calls.filter((call) => /^(PUT|PATCH|POST|move|add)/.test(call.kind));
    expect(writes.map((call) => call.kind)).toEqual([
      "PUT repos/owner/app/issues/1/labels",
      "PATCH repos/owner/app/issues/2",
      "PUT repos/owner/app/issues/2/labels",
    ]);
    expect(writes[2]?.input).toEqual({ labels: [] });
    expect(writes[0]?.input).toEqual({ labels: ["status: review"] });
  });

  test("says which column is missing", async () => {
    const lost = node({ labels: { nodes: [{ name: "status: design" }] } });
    const { api } = fake({ exists: true, issues: [lost] });
    await expect(syncBoard(api, api, "owner/app")).rejects.toThrow('no column "Design"');
  });
});
