import { expect, test } from "bun:test";
import { join } from "node:path";
import { ENVIRONMENTS } from "../lib/bootstrap.ts";

const root = join(import.meta.dir, "..", "..");
const read = (path: string) => Bun.file(join(root, ".github", path)).text();

interface Job {
  if?: string;
  environment?: string | { name: string };
}

test("main requires a deployment that only a run of dev can make", async () => {
  const main = JSON.parse(await read("rulesets/main.json")) as {
    rules: { type: string; parameters?: { required_deployment_environments?: string[] } }[];
  };
  const rule = main.rules.find(({ type }) => type === "required_deployments");
  const required = rule?.parameters?.required_deployment_environments ?? [];
  expect(required).toEqual(["from-dev"]);
  // Only the branch dev may deploy there, whatever a workflow of another branch says.
  expect(ENVIRONMENTS).toContainEqual({ name: "from-dev", branch: "dev" });
  const { jobs, concurrency } = Bun.YAML.parse(await read("workflows/ci.yml")) as {
    jobs: Record<string, Job>;
    concurrency: { group: string };
  };
  const deploys = Object.values(jobs).filter(({ environment }) => environment === "from-dev");
  // Also a manual run: a merge by Auto merge starts CI that way.
  expect(deploys.map((job) => job.if)).toEqual([
    "github.ref == 'refs/heads/dev' && github.event_name != 'pull_request'",
  ]);
  // One group per commit: a waiting run of dev's newest commit must not give way to an older one.
  expect(concurrency.group).toContain("|| github.sha");
});
