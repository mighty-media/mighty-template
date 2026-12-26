import { describe, expect, test } from "bun:test";
import { type GateInput, gate, parseSpec, SECTIONS } from "../lib/gate.ts";

const template = await Bun.file(new URL("../../specs/0000-template.md", import.meta.url)).text();
const complete = [
  "---\nissue: 12\nstatus: approved\ndesign: none\n---\n# T",
  ..."Problem Design Behaviour Algorithm Abstraction Security Performance Verification"
    .split(" ")
    .map((section) => `## ${section}\n\nText.`),
].join("\n\n");

const input = (change: Partial<GateInput>): GateInput => ({
  title: "feat: search",
  body: "Spec: `specs/0012-search.md`",
  author: "someone",
  files: ["packages/core/src/note.ts", "apps/website/content/docs/search.mdx"],
  readBase: async (path) => (path === "TOGETHER.md" ? null : complete),
  labels: async () => [],
  ...change,
});

describe("spec gate", () => {
  test("asks every pull request for what belongs together, except update bots", async () => {
    const list = "| N | When | With | Why |\n| - | - | - | - |\n| a | `a/**` | `b.md` | x |";
    const readBase = async (path: string) => (path === "TOGETHER.md" ? list : null);
    const change = { title: "fix: a", body: "", files: ["a/b.ts"], readBase };
    expect(await gate(input(change))).toHaveLength(1);
    expect(await gate(input({ ...change, author: "dependabot[bot]" }))).toEqual([]);
  });

  test("ignores changes that are not features", async () => {
    expect(await gate(input({ title: "fix: typo", body: "" }))).toEqual([]);
  });

  test("wants a spec that is already merged", async () => {
    expect(await gate(input({ body: "" }))).toHaveLength(1);
    expect(await gate(input({ readBase: async () => null }))).toEqual([
      "specs/0012-search.md is not on the base branch yet. Merge the spec first.",
    ]);
    expect(await gate(input({ title: "feat(app)!: search" }))).toEqual([]);
  });

  test("refuses a draft with empty sections, such as the template", async () => {
    const problems = await gate(
      input({ readBase: async (path) => (path === "TOGETHER.md" ? null : template) }),
    );
    expect(problems[0]).toContain('status "draft"');
    expect(parseSpec(complete).empty).toEqual([]);
    expect(parseSpec("").empty).toEqual(SECTIONS);
  });

  test("wants an approved design for visible changes", async () => {
    const files = ["apps/app/src/routes/index.tsx", "apps/website/content/docs/index.mdx"];
    expect((await gate(input({ files })))[0]).toContain("design: approved");
    expect(await gate(input({ files, labels: async () => ["design: approved"] }))).toEqual([]);
  });

  test("wants the docs to change with a feature, or a reason why not", async () => {
    const files = ["packages/core/src/note.ts"];
    expect(await gate(input({ files }))).toEqual([
      "A feature updates the docs, or says `Docs: none — reason` in the description.",
    ]);
    const spec = "Spec: `specs/0012-search.md`";
    expect(await gate(input({ files, body: `${spec}\nDocs: none — internal only` }))).toEqual([]);
    expect(await gate(input({ files, body: `${spec}\nDocs: none` }))).toHaveLength(1);
  });
});
