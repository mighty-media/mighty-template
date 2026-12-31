/** CI entry of the spec gate. Needs `REPO`, `PR_NUMBER` and `GH_TOKEN`. */
import { gate } from "./lib/gate.ts";
import { github } from "./lib/github.ts";

const { REPO, PR_NUMBER } = process.env;
if (!REPO || !PR_NUMBER) throw new Error("REPO and PR_NUMBER are required");
const api = github(REPO);

const pull = await api.get<{
  title: string;
  body: string | null;
  user: { login: string };
  base: { sha: string };
  head: { ref: string; repo: { full_name: string } | null };
}>(`pulls/${PR_NUMBER}`);
const files = await api.all<{ filename: string; previous_filename?: string }>(
  `pulls/${PR_NUMBER}/files`,
);
const problems = await gate({
  title: pull.title,
  body: pull.body ?? "",
  author: pull.user.login,
  branch: pull.head.repo?.full_name === REPO ? pull.head.ref : null,
  // A moved file counts under both names.
  files: files.flatMap((file) => [file.filename, file.previous_filename ?? file.filename]),
  readBase: (path) => api.file(path, pull.base.sha),
  labels: async (issue) => {
    const { labels } = await api.get<{ labels: { name: string }[] }>(`issues/${issue}`);
    return labels.map((label) => label.name);
  },
});
for (const problem of problems) console.log(`::error::${problem}`);
process.exit(problems.length > 0 ? 1 : 0);
