import { describe, expect, test } from "bun:test";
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
    for (const { workflow, inputs } of startedAfterMerge(1)) {
      const text = await Bun.file(`${import.meta.dir}/../../.github/workflows/${workflow}`).text();
      const { on } = Bun.YAML.parse(text) as {
        on: { workflow_dispatch?: { inputs?: Record<string, unknown> } | null };
      };
      expect(on).toHaveProperty("workflow_dispatch");
      for (const name of Object.keys(inputs ?? {})) {
        expect(on.workflow_dispatch?.inputs).toHaveProperty(name);
      }
    }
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
