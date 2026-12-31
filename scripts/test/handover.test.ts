import { describe, expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { liveVerdict, proven } from "../lib/automerge.ts";
import { type Ruleset, withProof } from "../lib/bootstrap.ts";
import { changedScripts } from "../lib/dependencies.ts";
import { handover } from "../lib/handover.ts";
import { liveStatus } from "../lib/live.ts";
import { relayed } from "../lib/proof.ts";

const SHA = "a".repeat(40);
const status = { sha: SHA, context: "merge-rules", state: "success", description: "ok" };

describe("handing statuses to the job with the key", () => {
  test("writes the whole list each time", async () => {
    const folder = await mkdtemp(join(tmpdir(), "handover-"));
    const file = join(folder, "out");
    const hand = handover(file);
    await hand(status);
    await hand({ ...status, state: "pending" });
    const lines = (await readFile(file, "utf8")).trim().split("\n");
    expect(JSON.parse(lines.at(-1)?.replace("statuses=", "") ?? "")).toHaveLength(2);
    await rm(folder, { recursive: true });
  });

  test("takes only commits, known states and the job's own contexts", () => {
    const take = (over: object) => () =>
      relayed(JSON.stringify([{ ...status, ...over }]), ["merge-rules"]);
    expect(take({})()).toEqual([status]);
    expect(take({ context: "approval" })).toThrow("Not a status");
    expect(take({ sha: "dev" })).toThrow("Not a commit");
    expect(take({ state: "passed" })).toThrow("Not a state");
  });
});

describe("live tests read from their jobs", () => {
  const job = (name: string, conclusion: string | null) => ({ name, conclusion });
  const state = (...jobs: ReturnType<typeof job>[]) => liveStatus(SHA, jobs).state;

  test("leaves out what only acts on the results", () => {
    expect(state(job("scope", "success"), job("iOS", "skipped"))).toBe("success");
    expect(state(job("scope", "success"), job("release-pr", "failure"))).toBe("success");
  });

  test("passes nothing that failed, did not finish or never ran", () => {
    expect(state(job("web", "failure"))).toBe("failure");
    expect(state(job("web", "cancelled"))).toBe("error");
    expect(state(job("web", null))).toBe("error");
    expect(state(job("report", "success"))).toBe("error");
  });
});

test("counts only what the App said", () => {
  const by = (context: string, login: string) => ({
    context,
    state: "success",
    description: null,
    creator: { login },
  });
  const counted = proven(
    {
      checks: new Map([["approval", "success"]]),
      statuses: new Map([["ai-consensus", "success"]]),
    },
    [by("gate", "app[bot]"), by("approval", "github-actions[bot]")],
    "app[bot]",
  );
  expect(counted.checks.get("approval")).toBeNull();
  expect(counted.checks.get("gate")).toBe("success");
  expect(counted.statuses.get("ai-consensus")).toBe("pending");
});

test("lists a package.json whose scripts changed, and nothing else", () => {
  const manifest = (scripts: object, version = "1") => JSON.stringify({ version, scripts });
  const changed = (after: string, path = "package.json") =>
    changedScripts(path, manifest({ a: "1", b: "2" }), after);
  expect(changed(manifest({ b: "2", a: "1" }, "2"))).toEqual([]);
  expect(changed(manifest({ a: "true", b: "2" }))).toEqual(["package.json"]);
  expect(changed("not read", "Cargo.toml")).toEqual([]);
});

test("once the App exists only its results open dev and main", () => {
  const rules = (name: string): Ruleset => ({
    name,
    bypass_actors: [{}],
    rules: [
      {
        type: "required_status_checks",
        parameters: {
          required_status_checks: [{ context: "approval", integration_id: 1 }],
        },
      },
    ],
  });
  const dev = withProof(rules("dev"), 9);
  expect(dev.bypass_actors).toEqual([]);
  expect(dev.rules[0]?.parameters?.strict_required_status_checks_policy).toBe(true);
  expect(dev.rules[0]?.parameters?.required_status_checks).toEqual(
    ["approval", "gate", "ai-consensus", "merge-rules"].map((context) => ({
      context,
      integration_id: 9,
    })),
  );
  const main = withProof(rules("main"), 9);
  expect(main.bypass_actors).toHaveLength(1);
  expect(main.rules[0]?.parameters?.required_status_checks?.[0]?.integration_id).toBe(1);
  expect(withProof(rules("main owners"), 9)).toEqual(rules("main owners"));
});

test("a failure of dev counts before the App repeats it, a success only from the App", () => {
  const said = (state: string, login: string) => ({
    context: "live-tests",
    state,
    description: null,
    creator: { login },
  });
  const actions = "github-actions[bot]";
  expect(liveVerdict([said("failure", actions)], "app[bot]")).toBe("red");
  expect(liveVerdict([said("success", actions)], "app[bot]")).toBeUndefined();
  expect(liveVerdict([said("success", "app[bot]")], "app[bot]")).toBe("green");
  expect(liveVerdict([said("success", actions)], null)).toBe("green");
});

test("a manifest that does not parse waits for a person", () => {
  expect(changedScripts("package.json", "{}", "{")).toEqual(["package.json"]);
});

test("writes nothing when there is nothing to hand over", async () => {
  const folder = await mkdtemp(join(tmpdir(), "handover-"));
  const file = join(folder, "out");
  await handover(file)();
  expect(await Bun.file(file).exists()).toBe(false);
  await rm(folder, { recursive: true });
});
