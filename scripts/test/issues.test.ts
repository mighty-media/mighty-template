import { describe, expect, test } from "bun:test";
import { github, type Run } from "../lib/github.ts";
import { close, type Issue, reopen, setStage } from "../lib/issues.ts";

function fake() {
  const calls: string[] = [];
  const run: Run = async (args, input) => {
    calls.push(`${args[1]} ${args[2]} ${input}`);
    return { code: 0, out: "", err: "" };
  };
  return { api: github("owner/app", run), calls };
}

const issue: Issue = {
  number: 4,
  state: "open",
  state_reason: null,
  title: "t",
  body: null,
  html_url: "https://github.com/owner/app/issues/4",
  labels: [{ name: "bug" }, { name: "status: ready" }],
};

describe("issues", () => {
  test("replaces only the status label, and does nothing when it is right", async () => {
    const { api, calls } = fake();
    await setStage(api, issue, "Ready");
    expect(calls).toEqual([]);
    await setStage(api, issue, "In review");
    await setStage(api, issue, "Done");
    expect(calls).toEqual([
      'PUT repos/owner/app/issues/4/labels {"labels":["bug","status: review"]}',
      'PUT repos/owner/app/issues/4/labels {"labels":["bug"]}',
    ]);
  });

  test("reopens and closes, with a comment when given", async () => {
    const { api, calls } = fake();
    await reopen(api, 4);
    await close(api, 4, "Released.");
    await close(api, 4);
    expect(calls).toEqual([
      'PATCH repos/owner/app/issues/4 {"state":"open"}',
      'POST repos/owner/app/issues/4/comments {"body":"Released."}',
      'PATCH repos/owner/app/issues/4 {"state":"closed","state_reason":"completed"}',
      'PATCH repos/owner/app/issues/4 {"state":"closed","state_reason":"completed"}',
    ]);
  });
});
