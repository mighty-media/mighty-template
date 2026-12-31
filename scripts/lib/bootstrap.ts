/**
 * Sets up the GitHub side of a repository made from the template: branches, merge settings,
 * labels, environments, branch rules and security features. Every step can run again, and a step
 * that the plan or account does not allow is reported instead of stopping the rest.
 */
import type { GitHub } from "./github.ts";
import { VERDICTS_NEEDED } from "./review.ts";
import { LABELS } from "./stages.ts";

export interface Ruleset {
  readonly name: string;
  readonly rules: readonly {
    readonly type: string;
    readonly parameters?: {
      required_status_checks?: { context: string; integration_id?: number }[];
      strict_required_status_checks_policy?: boolean;
    };
  }[];
  readonly bypass_actors?: readonly unknown[];
}

/**
 * Each environment may only be used by workflows that run on this branch. The review and the board
 * start from the default branch `main`, so that their code and keys are only used as released.
 */
export const ENVIRONMENTS = [
  { name: "ai", branch: "main" },
  { name: "development", branch: "dev" },
  // Proof that a commit is on dev: `main` only takes commits that were deployed here (ci.yml).
  { name: "from-dev", branch: "dev" },
  { name: "roadmap", branch: "main" },
  { name: "production", branch: "main" },
  // The key of the app that writes the results of verify.yml.
  { name: "proof", branch: "main" },
] as const;

/** How many reviewers of the AI review these secrets set up. */
const reviewers = (names: ReadonlySet<string>): number =>
  [
    names.has("GROQ_API_KEY"),
    names.has("OPENROUTER_API_KEY"),
    names.has("CLOUDFLARE_API_TOKEN") && names.has("CLOUDFLARE_ACCOUNT_ID"),
    names.has("CLAUDE_CODE_OAUTH_TOKEN") || names.has("ANTHROPIC_API_KEY"),
  ].filter(Boolean).length;

async function ensureBranches(github: GitHub): Promise<void> {
  const repository = await github.get<{ default_branch: string }>("");
  const sha = (branch: string) =>
    github.get<{ object: { sha: string } }>(`git/ref/heads/${branch}`).then(
      (ref) => ref.object.sha,
      () => null,
    );
  const from = await sha(repository.default_branch);
  if (!from) throw new Error(`Branch ${repository.default_branch} has no commit yet`);
  for (const branch of ["dev", "main"]) {
    if (!(await sha(branch))) {
      await github.send("POST", "git/refs", { ref: `refs/heads/${branch}`, sha: from });
    }
  }
}

async function ensureLabels(github: GitHub): Promise<void> {
  const existing = new Set((await github.all<{ name: string }>("labels")).map((l) => l.name));
  for (const label of LABELS) {
    if (existing.has(label.name)) {
      await github.send("PATCH", `labels/${encodeURIComponent(label.name)}`, {
        color: label.color,
        description: label.description,
      });
    } else await github.send("POST", "labels", label);
  }
}

/** Leaves the environment to `branch` alone: another one would get its secrets and deployments. */
async function ensureEnvironment(github: GitHub, name: string, branch: string): Promise<void> {
  await github.send("PUT", `environments/${name}`, {
    deployment_branch_policy: { protected_branches: false, custom_branch_policies: true },
  });
  const path = `environments/${name}/deployment-branch-policies`;
  const { branch_policies } = await github.get<{
    branch_policies: { id: number; name: string; type?: string }[];
  }>(path);
  const wanted = (policy: { name: string; type?: string }) =>
    policy.name === branch && policy.type !== "tag";
  for (const other of branch_policies.filter((policy) => !wanted(policy))) {
    await github.remove(`${path}/${other.id}`);
  }
  if (!branch_policies.some(wanted)) {
    await github.send("POST", path, { name: branch, type: "branch" });
  }
}

/** The names of the secrets listed at `path`; 30 is the most GitHub returns per page. */
async function secretNames(github: GitHub, path: string): Promise<string[]> {
  const names: string[] = [];
  for (let page = 1; ; page += 1) {
    const { secrets } = await github.get<{ secrets: { name: string }[] }>(
      `${path}?per_page=30&page=${page}`,
    );
    names.push(...secrets.map((secret) => secret.name));
    if (secrets.length < 30) return names;
  }
}

/** The review's job sees the secrets of its environment and those the organisation shares. */
async function hasReviewers(github: GitHub): Promise<boolean> {
  // A repository of a person has no organisation secrets.
  const shared = await secretNames(github, "actions/organization-secrets").catch(() => []);
  const own = await secretNames(github, "environments/ai/secrets").catch(() => []);
  return reviewers(new Set([...shared, ...own])) >= VERDICTS_NEEDED;
}

/** Whether the public support portal is set up, which takes over ideas and bugs. */
async function hasPortal(github: GitHub): Promise<boolean> {
  const { variables } = await github.get<{ variables: { name: string }[] }>(
    "environments/roadmap/variables",
  );
  return variables.some((variable) => variable.name === "QUACKBACK_URL");
}

/** Only the team opens issues here then. Without a portal, people could report nothing. */
async function restrictIssues(github: GitHub): Promise<void> {
  const { node_id } = await github.get<{ node_id: string }>("");
  await github.graphql(
    `mutation ($id: ID!) {
      updateRepository(input: { repositoryId: $id, issueCreationPolicy: COLLABORATORS_ONLY }) {
        clientMutationId
      }
    }`,
    { id: node_id },
  );
}

/** With fewer than two reviewers the check "ai-consensus" could never pass. */
export function withoutReview(ruleset: Ruleset): Ruleset {
  const rules = ruleset.rules.map((rule) => {
    const checks = rule.parameters?.required_status_checks;
    if (!checks) return rule;
    const required_status_checks = checks.filter((check) => check.context !== "ai-consensus");
    return { ...rule, parameters: { ...rule.parameters, required_status_checks } };
  });
  return { ...ruleset, rules };
}

/** What only the App of verify.yml may report, per rule set (specs/0140). */
const PROVEN: Readonly<Record<string, readonly string[]>> = {
  dev: ["approval", "gate", "ai-consensus", "merge-rules"],
  main: ["ai-consensus", "live-tests"],
};

/**
 * The rules once the App exists: its results alone count, and on `dev` also "merge-rules", an
 * up-to-date branch and no bypass for anyone.
 */
export function withProof(ruleset: Ruleset, appId: number): Ruleset {
  const proven = PROVEN[ruleset.name];
  if (!proven) return ruleset;
  const dev = ruleset.name === "dev";
  const rules = ruleset.rules.map((rule) => {
    const checks = rule.parameters?.required_status_checks;
    if (!checks) return rule;
    const missing = proven.filter((context) => !checks.some((check) => check.context === context));
    const required_status_checks = [...checks, ...missing.map((context) => ({ context }))].map(
      (check) => (proven.includes(check.context) ? { ...check, integration_id: appId } : check),
    );
    return {
      ...rule,
      parameters: {
        ...rule.parameters,
        ...(dev && { strict_required_status_checks_policy: true }),
        required_status_checks,
      },
    };
  });
  return { ...ruleset, rules, ...(dev && { bypass_actors: [] }) };
}

/**
 * The id of the App, `null` while the repository has none. It needs the variable with its name too,
 * without which the workflows do not count its results. Any other failure to read stops the rules:
 * they would be written without the App's protection.
 */
async function proofAppId(github: GitHub): Promise<number | null> {
  const read = async (name: string) => {
    try {
      return (await github.get<{ value?: string }>(`actions/variables/${name}`)).value;
    } catch (error) {
      if ((error as Error).message.includes("HTTP 404")) return undefined;
      throw error;
    }
  };
  const id = Number(await read("PROOF_APP_ID")) || null;
  return id && (await read("PROOF_APP_SLUG")) ? id : null;
}

async function ensureRuleset(github: GitHub, ruleset: Ruleset): Promise<void> {
  const existing = await github.get<{ id: number; name: string }[]>("rulesets");
  const found = existing.find((candidate) => candidate.name === ruleset.name);
  if (found) await github.send("PUT", `rulesets/${found.id}`, ruleset);
  else await github.send("POST", "rulesets", ruleset);
}

const SECURITY: readonly [string, (github: GitHub) => Promise<unknown>][] = [
  [
    "secret scanning with push protection",
    (github) =>
      github.send("PATCH", "", {
        security_and_analysis: {
          secret_scanning: { status: "enabled" },
          secret_scanning_push_protection: { status: "enabled" },
        },
      }),
  ],
  ["private vulnerability reports", (g) => g.send("PUT", "private-vulnerability-reporting", {})],
  ["Dependabot alerts", (g) => g.send("PUT", "vulnerability-alerts", {})],
  ["Dependabot security updates", (g) => g.send("PUT", "automated-security-fixes", {})],
  ["CodeQL", (g) => g.send("PATCH", "code-scanning/default-setup", { state: "configured" })],
];

/** Returns what a person still has to do by hand. */
export async function bootstrap(github: GitHub, rulesets: readonly Ruleset[]): Promise<string[]> {
  const manual: string[] = [];
  const step = async (what: string, task: () => Promise<unknown>) => {
    try {
      await task();
      console.log(`✓ ${what}`);
      return true;
    } catch (error) {
      console.log(`✗ ${what}: ${(error as Error).message}`);
      manual.push(what);
      return false;
    }
  };

  await step("Branches dev and main", () => ensureBranches(github));
  await step("Labels", () => ensureLabels(github));
  for (const { name, branch } of ENVIRONMENTS) {
    await step(`Environment ${name}`, () => ensureEnvironment(github, name, branch));
  }
  const review = await hasReviewers(github);
  if (!review) manual.push("Add two reviewer keys as secrets, then run this again");
  let appId: number | null = null;
  const known = await step("The App of Verify", async () => {
    appId = await proofAppId(github);
  });
  let protectedBranches = known;
  for (const ruleset of known ? rulesets : []) {
    const proven = appId ? withProof(ruleset, appId) : ruleset;
    const rules = review ? proven : withoutReview(proven);
    const done = await step(`Branch rules of ${ruleset.name}`, () => ensureRuleset(github, rules));
    protectedBranches &&= done;
  }
  await step("Merge settings and default branch main", () =>
    github.send("PATCH", "", {
      default_branch: "main",
      allow_squash_merge: true,
      allow_merge_commit: true,
      allow_rebase_merge: false,
      squash_merge_commit_title: "PR_TITLE",
      squash_merge_commit_message: "PR_BODY",
      // Without rules that forbid deleting, merging dev into main would delete dev.
      delete_branch_on_merge: protectedBranches,
    }),
  );
  await step("Actions may open pull requests", () =>
    github.send("PUT", "actions/permissions/workflow", {
      default_workflow_permissions: "read",
      can_approve_pull_request_reviews: true,
    }),
  );
  for (const [what, task] of SECURITY) await step(what, () => task(github));
  if (await hasPortal(github).catch(() => false)) {
    await step("Only collaborators open issues", () => restrictIssues(github));
  } else manual.push("When the support portal runs, run this again to close public issues");
  return manual;
}
