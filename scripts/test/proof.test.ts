import { describe, expect, test } from "bun:test";
import { createVerify, generateKeyPairSync } from "node:crypto";
import { join } from "node:path";
import { ENVIRONMENTS } from "../lib/bootstrap.ts";
import { github } from "../lib/github.ts";
import { appToken, proofStatuses, pullsFor, statusToken } from "../lib/proof.ts";

const root = join(import.meta.dir, "..", "..");
const SHA = "a".repeat(40);

describe("what the results say", () => {
  test("names the checks as the branch rules require them", () => {
    expect(proofStatuses({ checks: { result: "success" }, gate: { result: "failure" } })).toEqual([
      { context: "gate", state: "failure" },
      { context: "approval", state: "success" },
    ]);
  });

  test("never passes a cancelled part and leaves a skipped one alone", () => {
    expect(proofStatuses({ checks: { result: "skipped" }, gate: { result: "cancelled" } })).toEqual(
      [{ context: "gate", state: "error" }],
    );
  });
});

describe("which pull request", () => {
  const pull = (over: object) => ({
    number: 7,
    state: "open",
    base: { ref: "dev" },
    head: { sha: SHA, repo: { full_name: "owner/app" } },
    ...over,
  });
  const answering = (pulls: object[]) =>
    github("owner/app", async () => ({ code: 0, out: JSON.stringify(pulls), err: "" }));

  test("finds the open ones into dev", async () => {
    expect(await pullsFor(answering([pull({})]), SHA)).toEqual([7]);
    expect(await pullsFor(answering([pull({}), pull({ number: 8 })]), SHA)).toEqual([7, 8]);
  });

  test.each([
    ["closed", { state: "closed" }],
    ["into main", { base: { ref: "main" } }],
    ["of an older commit", { head: { sha: "b".repeat(40), repo: { full_name: "owner/app" } } }],
    ["from a fork", { head: { sha: SHA, repo: { full_name: "else/app" } } }],
  ])("leaves one that is %s", async (_, over) => {
    expect(await pullsFor(answering([pull(over)]), SHA)).toEqual([]);
  });

  test("refuses anything but a commit, which becomes part of a path", async () => {
    await expect(pullsFor(answering([]), "../secrets")).rejects.toThrow("Not a commit");
  });
});

describe("speaking as the app", () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
    publicKeyEncoding: { type: "spki", format: "pem" },
  });

  test("signs a short-lived claim", () => {
    const [header = "", claims = "", signature = ""] = appToken("42", privateKey, 1_000_000).split(
      ".",
    );
    const valid = createVerify("RSA-SHA256")
      .update(`${header}.${claims}`)
      .verify(publicKey, signature, "base64url");
    expect(valid).toBe(true);
    expect(JSON.parse(Buffer.from(claims, "base64url").toString())).toEqual({
      iat: 940,
      exp: 1540,
      iss: "42",
    });
  });

  test("asks for no more than writing statuses of this repository", async () => {
    const calls: unknown[] = [];
    const answer = async (url: string, init: RequestInit) => {
      calls.push([init.method ?? "GET", url, init.body && JSON.parse(String(init.body))]);
      return Response.json(url.endsWith("installation") ? { id: 5 } : { token: "t" });
    };
    expect(await statusToken(answer, "https://api.test", "owner/app", "jwt")).toBe("t");
    expect(calls).toEqual([
      ["GET", "https://api.test/repos/owner/app/installation", undefined],
      [
        "POST",
        "https://api.test/app/installations/5/access_tokens",
        { repositories: ["app"], permissions: { statuses: "write" } },
      ],
    ]);
  });

  test("stops when GitHub refuses, without repeating what it said", async () => {
    const refuse = async () => new Response("details", { status: 401 });
    await expect(statusToken(refuse, "https://api.test", "owner/app", "jwt")).rejects.toThrow(
      "GitHub refused repos/owner/app/installation: HTTP 401",
    );
  });
});

interface Step {
  uses?: string;
  with?: Record<string, unknown>;
}
interface Job {
  environment?: unknown;
  permissions?: Record<string, string>;
  steps?: Step[];
}

test("the key of the app is for main alone", () => {
  expect(ENVIRONMENTS).toContainEqual({ name: "proof", branch: "main" });
});

const restoresCache = (step: Step) =>
  /actions\/cache|rust-cache/.test(step.uses ?? "") ||
  (step.uses?.includes("setup-bun") === true && step.with?.["no-cache"] !== true);

/** The jobs of one workflow that hold a key or may write, and yet restore a cache. */
function unsafeJobs(jobs: Record<string, Job>): string[] {
  return Object.entries(jobs)
    .filter(
      ([, job]) =>
        job.environment !== undefined || Object.values(job.permissions ?? {}).includes("write"),
    )
    .filter(([, job]) => job.steps?.some(restoresCache))
    .map(([name]) => name);
}

test("no job that holds a key or may write restores a cache", async () => {
  const folder = join(root, ".github", "workflows");
  const unsafe: string[] = [];
  for await (const file of new Bun.Glob("*.yml").scan(folder)) {
    // ci.yml turns its caches off when Verify runs it, and its own runs hold no key.
    if (file === "ci.yml" || file === "verify.yml") continue;
    const { jobs } = Bun.YAML.parse(await Bun.file(join(folder, file)).text()) as {
      jobs: Record<string, Job>;
    };
    unsafe.push(...unsafeJobs(jobs).map((name) => `${file}: ${name}`));
  }
  expect(unsafe).toEqual([]);
});
