/**
 * Renames the template into a new app:
 *   bun run new-app --name "My App" --identifier com.company.myapp --domain myapp.com --color "#2f6fed"
 */
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { $ } from "bun";
import { repositoryFromRemote, rewrites, validate } from "./identity.ts";

const { values } = parseArgs({
  options: {
    name: { type: "string" },
    identifier: { type: "string" },
    domain: { type: "string" },
    color: { type: "string" },
  },
});
const root = fileURLToPath(new URL("..", import.meta.url));
const remote = await $`git -C ${root} remote get-url origin`.nothrow().quiet().text();
const identity = validate({ ...values, repository: repositoryFromRemote(remote) });
const current = await Bun.file(`${root}app.config.json`).json();
for (const [path, rewrite] of Object.entries(rewrites(identity, current.brandColor))) {
  const file = Bun.file(`${root}${path}`);
  await Bun.write(file, rewrite(await file.text()));
  console.log(`updated ${path}`);
}
console.log('Now fill the placeholders: git grep "{{" and git grep -F "[[" messages');
