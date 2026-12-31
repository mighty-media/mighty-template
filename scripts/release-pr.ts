/** CI entry after green live tests on dev. Does nothing until the next version is complete. Needs `REPO`, `GH_TOKEN` and `SHA`. */
import { github } from "./lib/github.ts";
import { openRelease, startReadiness, startReview } from "./lib/release-pr.ts";

const { REPO, SHA } = process.env;
if (!REPO || !SHA) throw new Error("REPO and SHA are required");
const api = github(REPO);
const owner = REPO.split("/")[0] as string;
const number = await openRelease(api, owner, SHA).catch((error) => {
  // Without the repository setting "Actions may create pull requests", a person opens it.
  if (!String(error.message).includes("HTTP 403")) throw error;
  console.log("::warning::Actions may not open pull requests here; open dev → main by hand.");
  return null;
});
if (number !== null && !(await startReadiness(api))) {
  console.log("::notice::The check release ready is not on the default branch yet.");
}
if (number !== null && !(await startReview(api, number))) {
  console.log(
    "::notice::The AI review is not on the default branch yet; it starts after this release.",
  );
}
