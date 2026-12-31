/**
 * One command after "Use this template" (see apps/website/content/docs/new-app.mdx). Needs the GitHub CLI, signed in as an
 * admin of the repository (`gh auth login`), and `ssh-keygen`.
 *
 *   bun run bootstrap [owner/repository]
 */
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { $ } from "bun";
import { bootstrap, type Keys, type Ruleset } from "./lib/bootstrap.ts";
import { github } from "./lib/github.ts";

async function repositoryOfOrigin(): Promise<string> {
  const url = (await $`git remote get-url origin`.text()).trim();
  const found = /github\.com[:/]([\w.-]+\/[\w.-]+?)(\.git)?$/.exec(url)?.[1];
  if (!found) throw new Error(`Cannot read the repository from ${url}; pass owner/repository`);
  return found;
}

const repo = process.argv[2] ?? (await repositoryOfOrigin());
const keys: Keys = {
  async create() {
    const folder = await mkdtemp(join(tmpdir(), "sync-key-"));
    const file = join(folder, "key");
    try {
      await $`ssh-keygen -q -t ed25519 -N "" -C ${"sync dev"} -f ${file}`;
      const publicKey = await readFile(`${file}.pub`, "utf8");
      return { publicKey: publicKey.trim(), privateKey: await readFile(file, "utf8") };
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  },
  async store(environment, name, value) {
    // Over standard input, so that the key never appears in a command line.
    const gh = Bun.spawn(["gh", "secret", "set", name, "--env", environment, "--repo", repo], {
      stdin: new TextEncoder().encode(value),
      stdout: "inherit",
      stderr: "inherit",
    });
    if ((await gh.exited) !== 0) throw new Error(`gh could not set ${name} of ${environment}`);
  },
};
const rulesets: Ruleset[] = await Promise.all(
  ["dev", "main", "main-owners"].map((name) =>
    Bun.file(new URL(`../.github/rulesets/${name}.json`, import.meta.url)).json(),
  ),
);
const manual = await bootstrap(github(repo), rulesets, keys);
const settings = `https://github.com/${repo}/settings`;
console.log(`
Next: add the secrets and variables of each environment (docs page Start a new app): ${settings}/environments`);
if (manual.length) console.log(`\nStill to do:\n${manual.map((item) => `- ${item}`).join("\n")}`);
