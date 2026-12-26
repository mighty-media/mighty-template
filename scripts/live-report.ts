/** CI entry after the live tests. Needs `REPO`, `GH_TOKEN`, `SHA`, `RUN_URL` and `NEEDS`. */
import { github } from "./lib/github.ts";
import { report } from "./lib/live.ts";

const { REPO, SHA, RUN_URL, NEEDS } = process.env;
if (!REPO || !SHA || !RUN_URL || !NEEDS) {
  throw new Error("REPO, SHA, RUN_URL and NEEDS are required");
}
await report(github(REPO), { sha: SHA, url: RUN_URL, jobs: JSON.parse(NEEDS) });
