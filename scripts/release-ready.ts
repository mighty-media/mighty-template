/** CI entry of the check `release ready`. Needs `REPO` and `GH_TOKEN`. */
import { github } from "./lib/github.ts";
import { allMilestones, lastRelease, missingForRelease, nextVersion } from "./lib/milestones.ts";

const { REPO } = process.env;
if (!REPO) throw new Error("REPO is required");
const api = github(REPO);
const text = (file: string) => Bun.file(new URL(`../apps/app/src-tauri/${file}`, import.meta.url));

const app = {
  tauri: String((await text("tauri.conf.json").json()).version),
  cargo: String(
    (Bun.TOML.parse(await text("Cargo.toml").text()) as { package: { version: string } }).package
      .version,
  ),
};
const next = nextVersion(await allMilestones(api), await lastRelease(api));
const problems = missingForRelease(next, app);
for (const problem of problems) console.log(`::error::${problem}`);
process.exit(problems.length > 0 ? 1 : 0);
