import { describe, expect, test } from "bun:test";
import { bootstrap, ENVIRONMENTS, type Ruleset, withoutReview } from "../lib/bootstrap.ts";
import { github, type Run } from "../lib/github.ts";
import { LABELS } from "../lib/stages.ts";

const rulesets: Ruleset[] = [
  {
    name: "dev",
    rules: [
      { type: "deletion" },
      {
        type: "required_status_checks",
        parameters: { required_status_checks: [{ context: "gate" }, { context: "ai-consensus" }] },
      },
    ],
  },
];

interface Options {
  secrets?: string[];
  shared?: string[];
  refused?: string;
  existing?: boolean;
  portal?: boolean;
  app?: Record<string, string>;
}

/** A repository that answers like GitHub and records every change. */
function fake({
  secrets = [],
  shared = [],
  refused = "never",
  existing = false,
  portal = true,
  app = {},
}: Options = {}) {
  const writes: { call: string; body: Record<string, unknown> }[] = [];
  const read = (path: string) => {
    if (path === "repos/owner/app") return { default_branch: "main", node_id: "R_1" };
    if (path.endsWith("environments/roadmap/variables")) {
      return { variables: portal ? [{ name: "QUACKBACK_URL" }] : [] };
    }
    if (path.includes("actions/variables/")) return { value: app[path.split("/").at(-1) ?? ""] };
    if (path.includes("git/ref/heads/")) {
      return path.endsWith("main") || existing ? { object: { sha: "abc" } } : null;
    }
    if (path.includes("/labels?")) return existing ? [{ name: "bug" }] : [];
    if (path.includes("environments/ai/secrets")) {
      return { secrets: secrets.map((name) => ({ name })) };
    }
    if (path.includes("actions/organization-secrets")) {
      return { total_count: shared.length, secrets: shared.map((name) => ({ name })) };
    }
    if (path.endsWith("deployment-branch-policies")) {
      const policies = [
        { id: 1, name: "dev" },
        { id: 2, name: "main" },
      ];
      return { branch_policies: existing ? policies : [] };
    }
    if (path.endsWith("/rulesets")) return existing ? [{ id: 4, name: "dev" }] : [];
    return {};
  };
  const run: Run = async (args, input) => {
    if (args[0] === "graphql") {
      writes.push({ call: "graphql", body: JSON.parse(input ?? "{}") });
      return { code: 0, out: "{}", err: "" };
    }
    const write = args[0] === "-X";
    const path = (write ? args[2] : args[0]) as string;
    const call = `${write ? args[1] : "GET"} ${path.replace("repos/owner/app/", "")}`;
    if (call.includes(refused)) return { code: 1, out: "", err: "HTTP 403" };
    if (!write) {
      const answer = read(path);
      const missing = answer === null;
      return { code: missing ? 1 : 0, out: JSON.stringify(answer), err: "HTTP 404" };
    }
    writes.push({ call, body: JSON.parse(input ?? "{}") });
    return { code: 0, out: "", err: "" };
  };
  return { api: github("owner/app", run), writes };
}

describe("bootstrap", () => {
  test("sets up a fresh repository", async () => {
    const { api, writes } = fake({ secrets: ["GROQ_API_KEY", "OPENROUTER_API_KEY"] });
    expect(await bootstrap(api, rulesets)).toEqual([]);
    const calls = writes.map((write) => write.call);
    expect(calls).toContain("POST git/refs");
    expect(calls.filter((call) => call === "POST labels")).toHaveLength(LABELS.length);
    for (const { name, branch } of ENVIRONMENTS) {
      expect(writes).toContainEqual({
        call: `POST environments/${name}/deployment-branch-policies`,
        body: { name: branch, type: "branch" },
      });
    }
    const rules = writes.find((write) => write.call === "POST rulesets")?.body;
    expect(JSON.stringify(rules)).toContain("ai-consensus");
    const settings = writes.find((write) => write.body.default_branch === "main")?.body;
    expect(settings?.delete_branch_on_merge).toBe(true);
    const restriction = writes.find((write) => write.call === "graphql")?.body;
    expect(JSON.stringify(restriction)).toContain("COLLABORATORS_ONLY");
    expect(restriction?.variables).toEqual({ id: "R_1" });
  });

  test("leaves each environment to its one branch", async () => {
    const { api, writes } = fake({ existing: true });
    await bootstrap(api, rulesets);
    // This repository allows dev and main everywhere.
    expect(writes.map((write) => write.call).filter((call) => call.startsWith("DELETE"))).toEqual(
      ENVIRONMENTS.map(({ name, branch }) => {
        const other = branch === "dev" ? 2 : 1;
        return `DELETE environments/${name}/deployment-branch-policies/${other}`;
      }),
    );
  });

  test("asks for the App's results only with both of its variables", async () => {
    const written = async (options: Options) => {
      const { api, writes } = fake({ secrets: ["GROQ_API_KEY", "OPENROUTER_API_KEY"], ...options });
      const manual = await bootstrap(api, rulesets);
      return { manual, rules: writes.find((write) => write.call === "POST rulesets")?.body };
    };
    const both = await written({ app: { PROOF_APP_ID: "9", PROOF_APP_SLUG: "proof" } });
    expect(JSON.stringify(both.rules)).toContain('"integration_id":9');
    const idOnly = await written({ app: { PROOF_APP_ID: "9" } });
    expect(JSON.stringify(idOnly.rules)).not.toContain("integration_id");
    // Rules written without knowing about the App would drop its protection.
    const unread = await written({ refused: "actions/variables" });
    expect(unread.rules).toBeUndefined();
    expect(unread.manual).toContain("The App of Verify");
  });

  test("keeps public issues open while there is no support portal", async () => {
    const { api, writes } = fake({
      portal: false,
      secrets: ["GROQ_API_KEY", "OPENROUTER_API_KEY"],
    });
    expect(await bootstrap(api, rulesets)).toEqual([
      "When the support portal runs, run this again to close public issues",
    ]);
    expect(writes.some((write) => write.call === "graphql")).toBe(false);
  });

  test("requires the review only where two reviewers are set up", async () => {
    const rulesFor = async (secrets: string[]) => {
      const { api, writes } = fake({ secrets });
      await bootstrap(api, rulesets);
      return JSON.stringify(writes.find((write) => write.call === "POST rulesets")?.body);
    };
    const cloudflare = ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID"];
    expect(await rulesFor(["GROQ_API_KEY", ...cloudflare])).toContain("ai-consensus");
    expect(await rulesFor(["GROQ_API_KEY", "ANTHROPIC_API_KEY"])).toContain("ai-consensus");
    expect(await rulesFor(["OPENROUTER_API_KEY", "GROQ_API_KEY"])).toContain("ai-consensus");
    for (const alone of [
      ["OPENROUTER_API_KEY"],
      cloudflare,
      ["GROQ_API_KEY", "CLOUDFLARE_API_TOKEN"],
    ]) {
      expect(await rulesFor(alone)).not.toContain("ai-consensus");
    }
    // Two secrets for Claude are still one reviewer.
    expect(await rulesFor(["CLAUDE_CODE_OAUTH_TOKEN", "ANTHROPIC_API_KEY"])).not.toContain(
      "ai-consensus",
    );
  });

  test("counts reviewer keys that the organisation shares with the repository", async () => {
    const { api, writes } = fake({ shared: ["OPENROUTER_API_KEY"], secrets: ["GROQ_API_KEY"] });
    expect(await bootstrap(api, rulesets)).toEqual([]);
    const rules = writes.find((write) => write.call === "POST rulesets")?.body;
    expect(JSON.stringify(rules)).toContain("ai-consensus");
  });

  test("updates what exists, and leaves the review rule out without a key", async () => {
    const { api, writes } = fake({ existing: true });
    const manual = await bootstrap(api, rulesets);
    expect(manual).toEqual(["Add two reviewer keys as secrets, then run this again"]);
    const calls = writes.map((write) => write.call);
    expect(calls).not.toContain("POST git/refs");
    expect(calls).toContain("PATCH labels/bug");
    expect(calls).toContain("PUT rulesets/4");
    expect(calls.some((call) => call.startsWith("POST environments"))).toBe(false);
    const rules = writes.find((write) => write.call === "PUT rulesets/4")?.body;
    expect(JSON.stringify(rules)).not.toContain("ai-consensus");
  });

  test("goes on after a refused step and keeps dev when rules are refused", async () => {
    const secrets = ["ANTHROPIC_API_KEY", "GROQ_API_KEY"];
    const { api, writes } = fake({ refused: "rulesets", secrets });
    const manual = await bootstrap(api, rulesets);
    expect(manual).toEqual(["Branch rules of dev"]);
    const settings = writes.find((write) => write.body.default_branch === "main")?.body;
    expect(settings?.delete_branch_on_merge).toBe(false);
  });

  test("keeps other checks when the review is left out", () => {
    const checks = withoutReview(rulesets[0] as Ruleset).rules[1]?.parameters;
    expect(checks?.required_status_checks).toEqual([{ context: "gate" }]);
  });
});
