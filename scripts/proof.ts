/**
 * CI entry of the jobs that hold the key of the GitHub App. `pick` writes the pull request of `SHA`
 * to `GITHUB_OUTPUT`, or that several share it (`verify.yml`). The others write statuses as the App
 * `APP_ID` with `APP_KEY`: `report` the results in `NEEDS` (`verify.yml`), `relay` the statuses in
 * `STATUSES` whose context is in `CONTEXTS`, and `live` the outcome of the live test run `RUN_ID`
 * (`proof-live.yml`). All need `REPO` and `GH_TOKEN`.
 */
import { appendFile } from "node:fs/promises";
import { commandRunner, github } from "./lib/github.ts";
import { liveStatus } from "./lib/live.ts";
import {
  appToken,
  proofStatuses,
  pullsFor,
  type Relayed,
  relayed,
  statusToken,
} from "./lib/proof.ts";

const need = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
};

const repo = need("REPO");
const api = github(repo);

async function write(statuses: readonly Relayed[]): Promise<void> {
  const jwt = appToken(need("APP_ID"), need("APP_KEY"), Date.now());
  const apiUrl = process.env.GITHUB_API_URL ?? "https://api.github.com";
  const token = await statusToken(fetch, apiUrl, repo, jwt);
  const app = github(repo, commandRunner("gh", { GH_TOKEN: token }));
  // What did not pass comes first: should writing stop half way, no old success stays beside it.
  const ordered = [...statuses].sort(
    (a, b) => Number(a.state === "success") - Number(b.state === "success"),
  );
  for (const { sha, ...status } of ordered) {
    await app.send("POST", `statuses/${sha}`, { ...status, target_url: need("RUN_URL") });
  }
}

const command = process.argv[2];
if (command === "pick") {
  const pulls = await pullsFor(api, need("SHA"));
  const only = pulls.length === 1 ? pulls[0] : "";
  await appendFile(need("GITHUB_OUTPUT"), `pr=${only}\nshared=${pulls.length > 1}\n`);
} else if (command === "report") {
  const sha = need("SHA");
  const results =
    process.env.SHARED === "true"
      ? [{ context: "gate", state: "failure", description: "Several pull requests share it" }]
      : proofStatuses(JSON.parse(need("NEEDS")));
  await write(results.map((status) => ({ sha, ...status })));
} else if (command === "relay") {
  await write(relayed(need("STATUSES"), need("CONTEXTS").split(",")));
} else if (command === "live") {
  const jobs = await api.all<{ name: string; conclusion: string | null }>(
    `actions/runs/${need("RUN_ID")}/jobs?filter=latest`,
    "jobs",
  );
  await write([liveStatus(need("SHA"), jobs)]);
} else throw new Error("Use pick, report, relay or live");
