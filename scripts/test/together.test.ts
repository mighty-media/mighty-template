import { describe, expect, test } from "bun:test";
import { LIST_PAGE, missing, named, parseTogether } from "../lib/together.ts";

const root = new URL("../../", import.meta.url);
const couples = parseTogether(await Bun.file(new URL(LIST_PAGE, root)).text());
const tracked = Bun.spawnSync(["git", "ls-files"], { cwd: root.pathname })
  .stdout.toString()
  .split("\n");

/** `a/{b,c}.ts` as the two paths it stands for, so that each of them is looked for. */
const expand = (pattern: string): string[] => {
  const braces = /\{([^{}]*)\}/.exec(pattern);
  if (!braces) return [pattern];
  const [whole, list = ""] = braces;
  return list.split(",").flatMap((part) => expand(pattern.replace(whole, part)));
};

describe("what belongs together", () => {
  test("names only paths that exist, so that a moved file cannot silence a row", () => {
    const patterns = couples.flatMap((couple) => [...couple.when, ...couple.change]);
    const stale = patterns
      .flatMap((pattern) => expand(pattern.replace(/^!/, "")))
      .filter((pattern) => !tracked.some((file) => named([pattern], file)));
    // Exclusions may name files that do not exist yet.
    expect(stale.filter((pattern) => !pattern.includes(".test."))).toEqual([]);
    expect(new Set(couples.map((couple) => couple.name)).size).toBe(couples.length);
  });

  test("asks for the counterpart", () => {
    const files = ["deploy/compose.yml"];
    const [problem] = missing(couples, files, "");
    expect(problem).toContain('"hosting": deploy/compose.yml changed');
    expect(missing(couples, [...files, "apps/website/content/docs/new-app.mdx"], "")).toEqual([]);
  });

  test("accepts a reason, but not a bare name or another row's", () => {
    const files = ["deploy/compose.yml"];
    expect(missing(couples, files, "Unchanged: hosting — only a comment")).toEqual([]);
    expect(missing(couples, files, "Unchanged: hosting")).toHaveLength(1);
    expect(missing(couples, files, "Unchanged: backend — only a comment")).toHaveLength(1);
  });

  test("leaves out what starts with an exclamation mark", () => {
    expect(named(["a/**", "!a/**/*.test.ts"], "a/x.test.ts")).toBe(false);
    expect(named(["a/**", "!a/**/*.test.ts"], "a/x.ts")).toBe(true);
  });

  test("stops on a malformed table instead of dropping a row", () => {
    const head = "| N | When | With | Why |\n| - | - | - | - |\n";
    expect(() => parseTogether(`${head}| a | nothing | \`b\` | x |`)).toThrow('row "a"');
    expect(() => parseTogether(`${head}| a | \`c\` | \`b\` | x`)).toThrow('row "a"');
    expect(() => parseTogether(`${head}| a | \`c\` | \`b\` |`)).toThrow('row "a"');
    expect(() => parseTogether(`${head}| a-b | \`c\` | \`b\` | x |`)).toThrow("one-word");
    expect(() => parseTogether("| N | When | With | Why |\n| a | `c` | `b` | x |")).toThrow(
      "table",
    );
  });
});
