/**
 * One command after "Use this template" (see apps/website/content/docs/new-app.mdx). Needs the GitHub CLI, signed in as an
 * admin of the repository (`gh auth login`).
 *
 *   bun run bootstrap [owner/repository]
 */
import { $ } from "bun";
import { bootstrap, type Ruleset } from "./lib/bootstrap.ts";
import { github } from "./lib/github.ts";

async function repositoryOfOrigin(): Promise<string> {
  const url = (await $`git remote get-url origin`.text()).trim();
  const found = /github\.com[:/]([\w.-]+\/[\w.-]+?)(\.git)?$/.exec(url)?.[1];
  if (!found) throw new Error(`Cannot read the repository from ${url}; pass owner/repository`);
  return found;
}

const repo = process.argv[2] ?? (await repositoryOfOrigin());
const rulesets: Ruleset[] = await Promise.all(
  ["dev", "main", "main-owners"].map((name) =>
    Bun.file(new URL(`../.github/rulesets/${name}.json`, import.meta.url)).json(),
  ),
);
const manual = await bootstrap(github(repo), rulesets);
const settings = `https://github.com/${repo}/settings`;
console.log(`
Next: add the secrets and variables of each environment (docs page Start a new app): ${settings}/environments`);
if (manual.length) console.log(`\nStill to do:\n${manual.map((item) => `- ${item}`).join("\n")}`);
