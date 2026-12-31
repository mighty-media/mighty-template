/** Holds a pull request against the list of what has to change together. */

export const LIST_PAGE = "apps/website/content/docs/what-belongs-together.mdx";

export interface Couple {
  readonly name: string;
  readonly when: readonly string[];
  readonly change: readonly string[];
}

const COLUMNS = 4;
const UNDERLINE = /^:?-+:?$/;
/** One word, as an `Unchanged:` line names it. */
const NAME = /^\w+$/;

const paths = (cell: string) => [...cell.matchAll(/`([^`]+)`/g)].map(([, path]) => path as string);

const cellsOf = (line: string) =>
  line
    .split("|")
    .slice(1, -1)
    .map((cell) => cell.trim());

/** The rows of the first table. Anything malformed stops the check instead of passing silently. */
export function parseTogether(text: string): Couple[] {
  const section = text.split(/^## /m)[0] ?? "";
  const [head, underline, ...rows] = section
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("|"));
  const underlined = cellsOf(underline ?? "").every((cell) => UNDERLINE.test(cell));
  if (!head || !underline || !underlined || !rows.length) {
    throw new Error(`${LIST_PAGE}: no table with a heading, an underline and rows.`);
  }
  return rows.map((line) => {
    const cells = cellsOf(line);
    const [name = "", when = "", change = ""] = cells;
    const couple = { name, when: paths(when), change: paths(change) };
    const whole = line.endsWith("|") && cells.length === COLUMNS;
    if (!whole || !NAME.test(name) || !couple.when.length || !couple.change.length) {
      throw new Error(
        `${LIST_PAGE}: the row "${name}" needs a one-word name, ${COLUMNS} cells and paths.`,
      );
    }
    return couple;
  });
}

/** Whether a file is named by the patterns and not left out by one starting with `!`. */
export function named(patterns: readonly string[], file: string): boolean {
  const matches = (pattern: string) => new Bun.Glob(pattern).match(file);
  const excluded = patterns.some((p) => p.startsWith("!") && matches(p.slice(1)));
  return !excluded && patterns.some((p) => !p.startsWith("!") && matches(p));
}

/** `Unchanged: name — reason` states on purpose that nothing needs to change. */
const DECLARATION = /^Unchanged:[ \t]*(\w+)[ \t]*[—:-]+[ \t]*\w/gim;

const declared = (body: string) =>
  new Set([...body.matchAll(DECLARATION)].map(([, name]) => (name as string).toLowerCase()));

/** One message for every counterpart that is missing. */
export function missing(
  couples: readonly Couple[],
  files: readonly string[],
  body: string,
): string[] {
  const unchanged = declared(body);
  return couples.flatMap(({ name, when, change }) => {
    const causes = files.filter((file) => named(when, file));
    const done = files.some((file) => named(change, file));
    if (!causes.length || done || unchanged.has(name.toLowerCase())) return [];
    return [
      `What belongs together, "${name}": ${causes.join(", ")} changed, so update ${change.join(" or ")} too, or add "Unchanged: ${name} — reason" to the description.`,
    ];
  });
}
