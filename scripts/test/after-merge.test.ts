import { describe, expect, test } from "bun:test";
import { chmod, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mergedPull, startAfterMerge, startedAfterMerge } from "../lib/after-merge.ts";
import { github } from "../lib/github.ts";

/** Records what is sent; a workflow in `failing` cannot be started. */
function fake(failing = "") {
  const sent: [string, unknown][] = [];
  const api = github("owner/app", async (args, input) => {
    const [path, body] = [args[2] ?? "", JSON.parse(input ?? "null")];
    if (failing && path.includes(failing)) return { code: 1, out: "", err: "gh: HTTP 422" };
    sent.push([path, body]);
    return { code: 0, out: "", err: "" };
  });
  return { api, sent };
}

const dispatches = (workflow: string) => `repos/owner/app/actions/workflows/${workflow}/dispatches`;

const root = join(import.meta.dir, "..", "..");

async function workflow(file: string) {
  const text = await Bun.file(join(root, ".github", "workflows", file)).text();
  return Bun.YAML.parse(text) as {
    on: { workflow_dispatch?: { inputs?: Record<string, unknown> } | null };
    jobs: Record<string, { if?: string }>;
  };
}

describe("after a merge by the pipeline", () => {
  test("starts the checks, and the board with the number of the pull request", async () => {
    const { api, sent } = fake();
    await startAfterMerge(api, 108);
    expect(sent).toEqual([
      [dispatches("ci.yml"), { ref: "dev" }],
      [dispatches("live.yml"), { ref: "dev" }],
      [dispatches("board.yml"), { ref: "dev", inputs: { pr: "108" } }],
    ]);
  });

  test("starts the others when one cannot be started", async () => {
    const { api, sent } = fake("ci.yml");
    await startAfterMerge(api, 108);
    expect(sent.map(([path]) => path)).toEqual([dispatches("live.yml"), dispatches("board.yml")]);
  });

  test("every workflow it starts can be started by hand and takes what it is given", async () => {
    for (const { workflow: file, inputs } of startedAfterMerge(1)) {
      const { on } = await workflow(file);
      expect(on).toHaveProperty("workflow_dispatch");
      for (const name of Object.keys(inputs ?? {})) {
        expect(on.workflow_dispatch?.inputs).toHaveProperty(name);
      }
    }
  });

  test("keeps a board run for one pull request to the labels", async () => {
    const { jobs } = await workflow("board.yml");
    expect(jobs.stage?.if).toContain("inputs.pr != ''");
    expect(jobs.sync?.if).toContain("!inputs.pr");
    expect(jobs.changelog?.if).toContain("!inputs.pr");
  });
});

describe("the pull request a board run is started for", () => {
  const answering = (merged: boolean, ref: string) =>
    github("owner/app", async (args) => ({
      code: 0,
      out: args[0] === "repos/owner/app/pulls/108" ? JSON.stringify({ merged, base: { ref } }) : "",
      err: "",
    }));

  test("counts only when it was merged into dev", async () => {
    expect(await mergedPull(answering(true, "dev"), "108")).toMatchObject({ merged: true });
    expect(await mergedPull(answering(false, "dev"), "108")).toBeNull();
    expect(await mergedPull(answering(true, "main"), "108")).toBeNull();
  });

  test("is named by a number and nothing else", async () => {
    for (const name of ["", "0", "#108", "108/files", "../issues/1", "1e3"]) {
      expect(mergedPull(answering(true, "dev"), name)).rejects.toThrow("Not a pull request number");
    }
  });
});

/** Stands in for `gh api`: reads are answered from made-up data, writes are logged. */
const FAKE_GH = `#!${process.execPath}
const args = Bun.argv.slice(3);
if (args[0] !== "-X") {
  console.log(JSON.stringify(JSON.parse(process.env.ANSWERS)[args[0].split("?")[0]]));
} else {
  const write = JSON.stringify([args[1], args[2], await Bun.stdin.json()]);
  require("node:fs").appendFileSync(process.env.WRITES, write + "\\n");
}
`;

/** Runs `board.ts stage` as Board does for a pull request that Auto merge names. */
async function stage(merged: boolean) {
  const dir = await mkdtemp(join(tmpdir(), "fake-gh-"));
  const writes = join(dir, "writes");
  const pull = { number: 108, draft: false, merged, body: "Issue: #107", base: { ref: "dev" } };
  const answers = {
    "repos/owner/app/pulls/108": pull,
    "repos/owner/app/pulls/108/files": [{ filename: "packages/data/src/sql.ts" }],
    "repos/owner/app/issues/107": {
      number: 107,
      state: "open",
      labels: [{ name: "bug" }, { name: "status: review" }],
    },
  };
  try {
    await Bun.write(join(dir, "gh"), FAKE_GH);
    await chmod(join(dir, "gh"), 0o755);
    const run = Bun.spawn([process.execPath, "scripts/board.ts", "stage"], {
      cwd: root,
      env: {
        ...process.env,
        PATH: `${dir}:${process.env.PATH}`,
        REPO: "owner/app",
        GITHUB_EVENT_NAME: "workflow_dispatch",
        MERGED_PR: "108",
        ANSWERS: JSON.stringify(answers),
        WRITES: writes,
      },
      stdout: "ignore",
      stderr: "inherit",
    });
    expect(await run.exited).toBe(0);
    const log = Bun.file(writes);
    return (await log.exists())
      ? (await log.text())
          .trim()
          .split("\n")
          .map((line) => JSON.parse(line))
      : [];
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

describe("the board run that Auto merge starts", () => {
  test("marks the issue of the merged pull request as on dev and closes it", async () => {
    expect(await stage(true)).toEqual([
      ["PUT", "repos/owner/app/issues/107/labels", { labels: ["bug", "status: on dev"] }],
      ["PATCH", "repos/owner/app/issues/107", { state: "closed", state_reason: "completed" }],
    ]);
  });

  test("changes nothing for a pull request that was not merged", async () => {
    expect(await stage(false)).toEqual([]);
  });
});
