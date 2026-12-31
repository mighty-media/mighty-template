/**
 * CI entry of `ci.yml` and `live.yml`: says which slow checks a change needs. Needs `REPO`,
 * `GH_TOKEN`, `SHA` and `GITHUB_OUTPUT`, plus `PR` for a pull request or `SINCE` for a push.
 */
import { appendFile } from "node:fs/promises";
import { github } from "./lib/github.ts";
import { scopeFor, scopeOutput } from "./lib/scope.ts";

const { REPO, SHA, PR, SINCE, GITHUB_OUTPUT } = process.env;
if (!REPO || !SHA || !GITHUB_OUTPUT) throw new Error("REPO, SHA and GITHUB_OUTPUT are required");

const api = github(REPO);
// The version of the commit that is checked: Verify runs this script from main.
const app = JSON.parse((await api.file("apps/app/src-tauri/tauri.conf.json", SHA)) ?? "{}");
const scope = await scopeFor(api, {
  version: String(app.version),
  sha: SHA,
  pull: PR ? Number(PR) : null,
  since: SINCE ?? "",
});
console.log(scope);
await appendFile(GITHUB_OUTPUT, scopeOutput(scope));
