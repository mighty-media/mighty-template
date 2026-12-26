/** CI entry of the spec gate. Needs `PR_TITLE`, `PR_BODY`, `BASE_SHA`, `REPO` and `gh`. */
import { $ } from "bun";
import { gate } from "./lib/gate.ts";

const { PR_TITLE = "", PR_BODY = "", BASE_SHA, REPO } = process.env;
if (!BASE_SHA || !REPO) throw new Error("BASE_SHA and REPO are required");

const changed = await $`git diff --name-only ${BASE_SHA}...HEAD`.text();
const problems = await gate({
  title: PR_TITLE,
  body: PR_BODY,
  files: changed.split("\n").filter(Boolean),
  readBase: async (path) => {
    const result = await $`git show ${`${BASE_SHA}:${path}`}`.nothrow().quiet();
    return result.exitCode === 0 ? result.stdout.toString() : null;
  },
  labels: async (issue) => {
    const names = await $`gh api ${`repos/${REPO}/issues/${issue}`} --jq .labels[].name`.text();
    return names.split("\n").filter(Boolean);
  },
});
for (const problem of problems) console.log(`::error::${problem}`);
process.exit(problems.length > 0 ? 1 : 0);
