/**
 * CI entry of `release.yml`, after a merge into `main`. Needs `REPO`, `GH_TOKEN` and `SHA`. The
 * version of the app decides the name of the release (see CONTRIBUTING.md).
 */
import { appendFile } from "node:fs/promises";
import { github } from "./lib/github.ts";
import { publishRelease, releaseOutput } from "./lib/release.ts";

const { REPO, SHA, GITHUB_OUTPUT } = process.env;
if (!REPO || !SHA) throw new Error("REPO and SHA are required");

const app = await Bun.file(
  new URL("../apps/app/src-tauri/tauri.conf.json", import.meta.url),
).json();
const result = await publishRelease(github(REPO), String(app.version), SHA);
console.log(
  result === "published"
    ? `Released version ${app.version}.`
    : `::notice::Version ${app.version} is already released; set the next one for the next release.`,
);
if (GITHUB_OUTPUT) await appendFile(GITHUB_OUTPUT, releaseOutput(result, String(app.version)));
