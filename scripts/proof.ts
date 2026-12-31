/**
 * CI entry of `verify.yml`. `pick` writes the pull request of `SHA` to `GITHUB_OUTPUT`, or that
 * several share it; `report` writes the results in `NEEDS` as the GitHub App `APP_ID` with
 * `APP_KEY`. Both need `REPO`,
 * `GH_TOKEN` and `SHA`.
 */
import { appendFile } from "node:fs/promises";
import { commandRunner, github } from "./lib/github.ts";
import { appToken, proofStatuses, pullsFor, statusToken } from "./lib/proof.ts";

const need = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
};

const repo = need("REPO");
const sha = need("SHA");

if (process.argv[2] === "pick") {
  const pulls = await pullsFor(github(repo), sha);
  const only = pulls.length === 1 ? pulls[0] : "";
  await appendFile(need("GITHUB_OUTPUT"), `pr=${only}\nshared=${pulls.length > 1}\n`);
} else if (process.argv[2] === "report") {
  const jwt = appToken(need("APP_ID"), need("APP_KEY"), Date.now());
  const apiUrl = process.env.GITHUB_API_URL ?? "https://api.github.com";
  const token = await statusToken(fetch, apiUrl, repo, jwt);
  const app = github(repo, commandRunner("gh", { GH_TOKEN: token }));
  const results =
    process.env.SHARED === "true"
      ? [{ context: "gate", state: "failure", description: "Several pull requests share it" }]
      : proofStatuses(JSON.parse(need("NEEDS")));
  for (const status of results) {
    await app.send("POST", `statuses/${sha}`, { ...status, target_url: need("RUN_URL") });
  }
} else throw new Error("Use pick or report");
