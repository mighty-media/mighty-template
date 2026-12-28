/** Licences that fit distributing the project under the EUPL 1.2. Keep in step with deny.toml. */
export const ALLOWED = new Set([
  "0BSD",
  "Apache-2.0",
  // Apache 2.0 that asks even less. The message compiler brings it in (Bytecode Alliance).
  "Apache-2.0 WITH LLVM-exception",
  "BlueOak-1.0.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "CC0-1.0",
  "CC-BY-4.0",
  "EUPL-1.2",
  "ISC",
  "MIT",
  "MIT-0",
  "MPL-2.0",
  "OFL-1.1",
  "Python-2.0",
  "Unicode-3.0",
  "Unlicense",
  "Zlib",
]);

const known = new Map([...ALLOWED].map((id) => [id.toLowerCase(), id]));

/**
 * Evaluates an SPDX expression as published in package.json: `OR` needs one allowed choice, `AND`
 * needs all of them. Parentheses only group one level, which is all npm packages use.
 */
export function isAllowed(expression: string): boolean {
  const text = expression.replace(/^\((.*)\)$/, "$1").trim();
  if (text.includes(" OR ")) return text.split(" OR ").some(isAllowed);
  if (text.includes(" AND ")) return text.split(" AND ").every(isAllowed);
  return known.has(text.toLowerCase());
}

interface Manifest {
  name?: string;
  version?: string;
  license?: unknown;
  licenses?: unknown;
}

/** The SPDX expression of a package.json, including the old `licenses` list. */
export function licenseOf(manifest: Manifest): string {
  const value = manifest.license ?? manifest.licenses;
  if (Array.isArray(value)) return value.map((entry) => entry?.type ?? entry).join(" OR ");
  if (value && typeof value === "object") return String((value as { type?: string }).type);
  return typeof value === "string" ? value : "none";
}
