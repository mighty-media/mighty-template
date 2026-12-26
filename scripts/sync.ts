/** CI entry after a release: brings it into `dev`. Needs a checkout that may push to `dev`. */
import { $ } from "bun";
import { syncDev } from "./lib/sync.ts";

const result = await syncDev(async (...args) => {
  const ran = await $`git ${args}`.nothrow().quiet();
  return { ok: ran.exitCode === 0, output: `${ran.stdout}${ran.stderr}` };
});
console.log(
  result === "level" ? "dev already contains main." : `dev now contains main (${result}).`,
);
