/** Fails when an installed package has a licence that does not fit: `bun scripts/license-check.ts`. */

import { fileURLToPath } from "node:url";
import { Glob } from "bun";
import { isAllowed, licenseOf } from "./lib/license.ts";

const store = fileURLToPath(new URL("../node_modules/.bun/", import.meta.url));
const found = new Map<string, string>();
// Bun keeps every installed package once, as `<name>@<version>/node_modules/<name>`.
for (const pattern of ["*/node_modules/*/package.json", "*/node_modules/@*/*/package.json"]) {
  for (const path of new Glob(pattern).scanSync({ cwd: store, onlyFiles: true })) {
    const manifest = await Bun.file(`${store}${path}`).json();
    if (manifest.name) found.set(`${manifest.name}@${manifest.version}`, licenseOf(manifest));
  }
}

const rejected = [...found].filter(([, license]) => !isAllowed(license));
for (const [name, license] of rejected) console.error(`${name}: ${license}`);
if (!found.size) throw new Error("No installed packages found, run bun install first");
console.log(`${found.size} packages, ${rejected.length} with a licence that is not allowed`);
process.exit(rejected.length ? 1 : 0);
