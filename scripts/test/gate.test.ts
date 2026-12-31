import { describe, expect, test } from "bun:test";
import { type GateInput, gate, parseSpec, SECTIONS } from "../lib/gate.ts";
import { LIST_PAGE } from "../lib/together.ts";

const template = await Bun.file(new URL("../../specs/0000-template.md", import.meta.url)).text();
const complete = [
  "---\nissue: 12\nstatus: approved\ndesign: none\n---\n# T",
  ..."Problem Design Behaviour Algorithm Abstraction Security Performance Verification"
    .split(" ")
    .map((section) => `## ${section}\n\nText.`),
].join("\n\n");

const unrelated = "| N | When | With | Why |\n| - | - | - | - |\n| a | `x/**` | `y.md` | x |";
/** A base branch with the list and, for every other path, `spec`. */
const base = (spec: string | null) => async (path: string) =>
  path === LIST_PAGE ? unrelated : spec;

const input = (change: Partial<GateInput>): GateInput => ({
  title: "feat: search",
  body: "Spec: `specs/0012-search.md`",
  author: "someone",
  branch: "claude/topic",
  files: ["packages/core/src/note.ts", "apps/website/content/docs/search.mdx"],
  readBase: base(complete),
  labels: async () => [],
  ...change,
});

describe("direction", () => {
  test("refuses main as the source, whoever opens it", async () => {
    for (const author of ["someone", "dependabot[bot]"]) {
      const problems = await gate(input({ branch: "main", author }));
      expect(problems[0]).toContain("never merged into `dev`");
    }
  });
});

describe("spec gate", () => {
  test("asks every pull request for what belongs together, except update bots", async () => {
    const list = "| N | When | With | Why |\n| - | - | - | - |\n| a | `a/**` | `b.md` | x |";
    const readBase = async (path: string) => (path === LIST_PAGE ? list : null);
    const change = { title: "fix: a", body: "", files: ["a/b.ts"], readBase };
    expect(await gate(input(change))).toHaveLength(1);
    expect(await gate(input({ ...change, author: "dependabot[bot]" }))).toEqual([]);
  });

  test("reads the list at its old place until the next release", async () => {
    const list = "| N | When | With | Why |\n| - | - | - | - |\n| a | `a/**` | `b.md` | x |";
    const readBase = async (path: string) => (path === "TOGETHER.md" ? list : null);
    const change = { title: "fix: a", body: "", files: ["a/b.ts"], readBase };
    expect(await gate(input(change))).toHaveLength(1);
  });

  test("refuses without a list, unless the pull request adds it", async () => {
    const change = { title: "fix: a", body: "", readBase: async () => null };
    expect(await gate(input({ ...change, files: ["a/b.ts"] }))).toEqual([
      `${LIST_PAGE} is missing on the base branch.`,
    ]);
    expect(await gate(input({ ...change, files: [LIST_PAGE] }))).toEqual([]);
  });

  test("ignores changes that are not features", async () => {
    expect(await gate(input({ title: "fix: typo", body: "" }))).toEqual([]);
  });

  test("wants a spec that is already merged", async () => {
    expect(await gate(input({ body: "" }))).toHaveLength(1);
    expect(await gate(input({ readBase: base(null) }))).toEqual([
      "specs/0012-search.md is not on the base branch yet. Merge the spec first.",
    ]);
    expect(await gate(input({ title: "feat(app)!: search" }))).toEqual([]);
  });

  test("refuses a draft with empty sections, such as the template", async () => {
    const problems = await gate(input({ readBase: base(template) }));
    expect(problems[0]).toContain('status "draft"');
    expect(parseSpec(complete).empty).toEqual([]);
    expect(parseSpec("").empty).toEqual(SECTIONS);
  });

  test("wants the data section from spec 0136 on, counted by the file name", async () => {
    const body = "Spec: `specs/0136-search.md`";
    const later = complete.replace("issue: 12", "issue: 136");
    expect(await gate(input({ body, readBase: base(later) }))).toEqual([
      "specs/0136-search.md has empty sections: Data.",
    ]);
    expect(await gate(input({ body, readBase: base(`${later}\n\n## Data\n\nNone.`) }))).toEqual([]);
    expect(await gate(input({ body, readBase: base(`${complete}\n\n## Data\n\nNone.`) }))).toEqual([
      "specs/0136-search.md names issue 12, not 136 as its file name does.",
    ]);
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
