/** Holds a pull request against `TOGETHER.md`, the list of what has to change together. */

export interface Couple {
  readonly name: string;
  readonly when: readonly string[];
  readonly change: readonly string[];
}

const ROW = /^\|([^|]+)\|([^|]+)\|([^|]+)\|[^|]+\|$/;

const paths = (cell: string) => [...cell.matchAll(/`([^`]+)`/g)].map(([, path]) => path as string);

/** The rows of the first table. A row without paths stops the check instead of passing silently. */
export function parseTogether(text: string): Couple[] {
  const section = text.split(/^## /m)[0] ?? "";
  const rows = section.split("\n").flatMap((line) => {
    const cells = ROW.exec(line.trim());
    return cells ? [cells.slice(1).map((cell) => cell.trim())] : [];
  });
  // The first two rows are the heading and its underline.
  return rows.slice(2).map(([name = "", when = "", change = ""]) => {
    const couple = { name, when: paths(when), change: paths(change) };
    if (!couple.when.length || !couple.change.length) {
      throw new Error(`TOGETHER.md: the row "${name}" lists no paths.`);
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
const declared = (body: string, name: string) =>
  new RegExp(`^Unchanged:[ \\t]*${RegExp.escape(name)}[ \\t]*[—:-]+[ \\t]*\\w`, "im").test(body);

/** One message for every counterpart that is missing. */
export function missing(
  couples: readonly Couple[],
  files: readonly string[],
  body: string,
): string[] {
  return couples.flatMap(({ name, when, change }) => {
    const causes = files.filter((file) => named(when, file));
    const done = files.some((file) => named(change, file));
    if (!causes.length || done || declared(body, name)) return [];
    return [
      `TOGETHER.md "${name}": ${causes.join(", ")} changed, so update ${change.join(" or ")} too, or add "Unchanged: ${name} — reason" to the description.`,
    ];
  });
}
