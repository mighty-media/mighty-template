/** Which libraries a changed manifest brings in. A new library changes the foundation (AGENTS.md). */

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

function libraries(path: string, text: string): Set<string> {
  const cargo = path.endsWith("Cargo.toml");
  const manifest = table(cargo ? Bun.TOML.parse(text) : JSON.parse(text));
  const sections = cargo
    ? [manifest, table(manifest.workspace), ...Object.values(table(manifest.target)).map(table)]
    : [manifest];
  const keys = cargo ? CARGO_KEYS : PACKAGE_KEYS;
  return new Set(
    sections.flatMap((section) =>
      keys.flatMap((key) =>
        Object.entries(table(section[key])).map(([name, spec]) => library(name, spec)),
      ),
    ),
  );
}

/**
 * The libraries in `after` that `before` did not use. New versions are not new libraries. A manifest
 * that does not parse cannot be judged, so it counts as one and waits for a person.
 */
export function newLibraries(path: string, before: string, after: string): string[] {
  try {
    const known = libraries(path, before);
    return [...libraries(path, after)].filter((name) => !known.has(name));
  } catch {
    return ["unreadable manifest"];
  }
}
