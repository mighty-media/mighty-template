/**
 * Starts a throwaway self-hosted Appwrite on this machine and prepares a project for the live
 * tests. For CI runners and local trials only: it creates its own admin account.
 *
 *   bun scripts/ci-appwrite.ts <directory>
 *
 * Adds APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID and APPWRITE_API_KEY to $GITHUB_ENV, or prints them.
 */
import { appendFile, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { $ } from "bun";
import { enableRuntime, prepareProject } from "./lib/appwrite-console.ts";

/** The self-hosted release the live tests run against. */
const VERSION = process.env.APPWRITE_VERSION || "2.8.2";
const START_ATTEMPTS = 120;
const POLL_MS = 5000;

const directory = resolve(process.argv[2] ?? "appwrite-ci");
// Function containers must reach Appwrite by this address, so "localhost" cannot work.
const address = process.env.APPWRITE_HOST || (await $`hostname -I`.text()).trim().split(" ")[0];
if (!address) throw new Error("No network address found; set APPWRITE_HOST");

await mkdir(`${directory}/appwrite`, { recursive: true });
const volume = `${directory}/appwrite:/usr/src/code/appwrite:rw`;
const image = `appwrite/appwrite:${VERSION}`;
await $`docker run --rm -v /var/run/docker.sock:/var/run/docker.sock -v ${volume} --entrypoint install ${image} --interactive=N --no-start=true --database=postgresql --domain=${address} --http-port=80 --https-port=8443`;
// The installer runs as root; the steps after it, on a CI runner, do not.
const owner = `${process.getuid?.() ?? 0}:${process.getgid?.() ?? 0}`;
await $`docker run --rm -v ${volume} --entrypoint chown ${image} -R ${owner} /usr/src/code/appwrite`;
const settings = `${directory}/appwrite/.env`;
await Bun.write(settings, enableRuntime(await Bun.file(settings).text()));
await $`docker compose -f ${`${directory}/appwrite/docker-compose.yml`} up -d`;

const endpoint = `http://${address}/v1`;
for (let attempt = 1; ; attempt++) {
  const up = await fetch(`${endpoint}/health/version`).then(
    (response) => response.ok,
    () => false,
  );
  if (up) break;
  if (attempt === START_ATTEMPTS) throw new Error(`Appwrite did not answer at ${endpoint}`);
  await Bun.sleep(POLL_MS);
}

const { project, key } = await prepareProject(endpoint);
const lines = `APPWRITE_ENDPOINT=${endpoint}\nAPPWRITE_PROJECT_ID=${project}\nAPPWRITE_API_KEY=${key}\n`;
if (process.env.GITHUB_ENV) {
  console.log(`::add-mask::${key}`);
  await appendFile(process.env.GITHUB_ENV, lines);
} else {
  console.log(lines);
}
