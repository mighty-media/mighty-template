import { expect, test } from "bun:test";

/** Where Markdown may live (AGENTS.md, "One home for every fact"). */
const HOMES =
  /^((README|AGENTS|CLAUDE|VALUES)\.md$|apps\/website\/content\/|apps\/website\/diagrams\/README\.md$|specs\/|\.github\/((CONTRIBUTING|SECURITY|pull_request_template)\.md$|review\/rules\.md$))/;

test("no Markdown outside its home", () => {
  const root = new URL("../../", import.meta.url).pathname;
  const files = Bun.spawnSync(["git", "ls-files", "*.md", "*.mdx"], { cwd: root })
    .stdout.toString()
    .split("\n")
    .filter(Boolean);
  expect(files.length).toBeGreaterThan(0);
  expect(files.filter((file) => !HOMES.test(file))).toEqual([]);
});

test("the page GitHub links for contributors holds only links", async () => {
  const text = await Bun.file(new URL("../../.github/CONTRIBUTING.md", import.meta.url)).text();
  const lines = text.split("\n").filter((line) => line && !line.startsWith("# "));
  expect(lines.filter((line) => !/^- \[[^\]]+\]\([^)]+\)$/.test(line))).toEqual([]);
});
