/**
 * What a changed manifest brings: new libraries, which change the foundation (AGENTS.md), and major
 * updates, which may break what uses them.
 */

/** `Bun.TOML` and JSON both give plain objects. */
type Table = Record<string, unknown>;

const table = (value: unknown): Table =>
  value && typeof value === "object" ? (value as Table) : {};

const PACKAGE_KEYS = [
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies",
];
const CARGO_KEYS = ["dependencies", "dev-dependencies", "build-dependencies"];

/** What is really installed: an alias `npm:other@1` or `package = "other"` names another library. */
function library(name: string, spec: unknown): string {
  if (typeof spec === "string" && spec.startsWith("npm:")) {
    return spec.slice("npm:".length).replace(/(?<=.)@[^@]*$/, "");
  }
  return String(table(spec).package ?? name);
}

/** The first number of a version that breaks callers when it changes: below 1.0 the second one. */
function breaking(spec: unknown): string {
  const version = typeof spec === "string" ? spec : String(table(spec).version ?? "");
  // After the last `@`, so that the name in an alias such as `npm:s3@2.0.0` is not read.
  const [, major = "", minor = "0"] =
    /(\d+)(?:\.(\d+))?/.exec(version.split("@").at(-1) ?? "") ?? [];
  return major === "0" ? `0.${minor}` : major;
}

/** Every library of a manifest with the breaking numbers of its versions. */
function libraries(path: string, text: string): Map<string, Set<string>> {
  const cargo = path.endsWith("Cargo.toml");
  const manifest = table(cargo ? Bun.TOML.parse(text) : JSON.parse(text));
  const sections = cargo
    ? [manifest, table(manifest.workspace), ...Object.values(table(manifest.target)).map(table)]
    : [manifest];
  const keys = cargo ? CARGO_KEYS : PACKAGE_KEYS;
  const found = new Map<string, Set<string>>();
  for (const section of sections) {
    for (const key of keys) {
      for (const [name, spec] of Object.entries(table(section[key]))) {
        const real = library(name, spec);
        found.set(real, (found.get(real) ?? new Set()).add(breaking(spec)));
      }
    }
  }
  return found;
}

/**
 * The libraries in `after` that `before` did not use. New versions are not new libraries. A manifest
 * that does not parse cannot be judged, so it counts as one and waits for a person.
 */
export function newLibraries(path: string, before: string, after: string): string[] {
  try {
    const known = libraries(path, before);
    return [...libraries(path, after).keys()].filter((name) => !known.has(name));
  } catch {
    return ["unreadable manifest"];
  }
}

/** The libraries whose major version changes; an unreadable manifest counts as one. */
export function majorUpdates(path: string, before: string, after: string): string[] {
  try {
    const old = libraries(path, before);
    return [...libraries(path, after)]
      .filter(([name, versions]) => {
        const had = old.get(name);
        return had !== undefined && [...versions].some((version) => !had.has(version));
      })
      .map(([name]) => name);
  } catch {
    return ["unreadable manifest"];
  }
}

/** Whether a `package.json` runs other commands than before; lists the file when it does. */
export function changedScripts(path: string, before: string, after: string): string[] {
  if (!path.endsWith("package.json")) return [];
  const scripts = (text: string) => {
    const found: Record<string, string> = JSON.parse(text).scripts ?? {};
    return JSON.stringify(Object.entries(found).sort(([a], [b]) => a.localeCompare(b)));
  };
  try {
    return scripts(before) === scripts(after) ? [] : [path];
  } catch {
    // What cannot be read waits for a person, and the other pull requests are still judged.
    return [path];
  }
}
