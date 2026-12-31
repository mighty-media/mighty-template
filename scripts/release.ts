/**
 * CI entry of `release.yml`, after a merge into `main`. Needs `REPO`, `GH_TOKEN` and `SHA`. The
 * version of the app decides the name of the release (see apps/website/content/docs/releases.mdx). Without an argument
 * it writes the draft; `publish` makes it public once everything passed.
 */
import { appendFile } from "node:fs/promises";
import { github } from "./lib/github.ts";
import { draftRelease, publishRelease, releaseOutput } from "./lib/release.ts";

const { REPO, SHA, GITHUB_OUTPUT } = process.env;
if (!REPO || !SHA) throw new Error("REPO and SHA are required");

const app = await Bun.file(
  new URL("../apps/app/src-tauri/tauri.conf.json", import.meta.url),
).json();
if (process.argv[2] === "publish") {
  await publishRelease(github(REPO), String(app.version));
  console.log(`Released version ${app.version}.`);
} else {
  const result = await draftRelease(github(REPO), String(app.version), SHA);
  console.log(
    result === "drafted"
      ? `Drafted version ${app.version}.`
      : `::notice::Version ${app.version} is already released; set the next one for the next release.`,
  );
  if (GITHUB_OUTPUT) await appendFile(GITHUB_OUTPUT, releaseOutput(result, String(app.version)));
}
