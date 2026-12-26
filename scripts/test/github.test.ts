import { describe, expect, test } from "bun:test";
import { commandRunner, github, type Run } from "../lib/github.ts";

/** Records every call and answers from the given function. */
function fake(answer: (args: readonly string[], input?: string) => [number, string, string?]) {
  const calls: { args: readonly string[]; input?: string }[] = [];
  const run: Run = async (args, input) => {
    calls.push({ args, input });
    const [code, out, err = ""] = answer(args, input);
    return { code, out, err };
  };
  return { api: github("owner/app", run), calls };
}

const list = (length: number) => Array.from({ length }, (_, id) => ({ id }));

describe("github", () => {
  test("follows every page, also of wrapped lists", async () => {
    const { api, calls } = fake((args) => [
      0,
      JSON.stringify(args[0]?.endsWith("&page=1") ? list(100) : list(3)),
    ]);
    expect(await api.all("pulls?state=open")).toHaveLength(103);
    expect(calls.map((call) => call.args[0])).toEqual([
      "repos/owner/app/pulls?state=open&per_page=100&page=1",
      "repos/owner/app/pulls?state=open&per_page=100&page=2",
    ]);
    const wrapped = fake(() => [0, JSON.stringify({ check_runs: list(2) })]);
    expect(await wrapped.api.all("commits/abc/check-runs", "check_runs")).toHaveLength(2);
  });

  test("reads files, and knows a missing one from a failure", async () => {
    expect(await fake(() => [0, "text"]).api.file("specs/a.md", "abc")).toBe("text");
    const missing = fake(() => [1, "", "gh: Not Found (HTTP 404)"]);
    expect(await missing.api.file("specs/a.md", "abc")).toBeNull();
    const broken = fake(() => [1, "", "gh: Bad credentials (HTTP 401)"]);
    await expect(broken.api.file("specs/a.md", "abc")).rejects.toThrow("401");
  });

  test("sends a JSON body and accepts an empty answer", async () => {
    const { api, calls } = fake(() => [0, ""]);
    expect(await api.send("POST", "issues/1/comments", { body: "hi" })).toBeUndefined();
    expect(calls[0]).toEqual({
      args: ["-X", "POST", "repos/owner/app/issues/1/comments", "--input", "-"],
      input: '{"body":"hi"}',
    });
    const created = fake(() => [0, '{"number":7}']);
    expect(await created.api.send<{ number: number }>("POST", "pulls", {})).toEqual({ number: 7 });
  });

  test("throws the message of a failed call", async () => {
    const failing = fake(() => [1, "", "gh: Validation Failed (HTTP 422)"]);
    await expect(failing.api.get("pulls/1")).rejects.toThrow("Validation Failed");
    await expect(failing.api.diff(1)).rejects.toThrow("422");
  });

  test("runs the command with the arguments and the input", async () => {
    expect(await commandRunner("echo")(["repos/a"])).toMatchObject({
      code: 0,
      out: "api repos/a\n",
    });
    // There is no file "api": the input still arrives and the failure is reported.
    const answer = await commandRunner("cat")(["-"], "body");
    expect(answer).toMatchObject({ code: 1, out: "body" });
    expect(answer.err).toContain("api");
  });
});

describe("github GraphQL and absolute paths", () => {
  test("sends a query with variables and returns the data", async () => {
    const { api, calls } = fake(() => [0, '{"data":{"id":1}}']);
    expect(await api.graphql<{ id: number }>("query {id}", { a: 1 })).toEqual({ id: 1 });
    expect(calls[0]).toEqual({
      args: ["graphql", "--input", "-"],
      input: '{"query":"query {id}","variables":{"a":1}}',
    });
  });

  test("leaves the repository for a path with a slash", async () => {
    const { api, calls } = fake(() => [0, ""]);
    await api.send("POST", "/orgs/o/projectsV2/1/views", {});
    expect(calls[0]?.args[2]).toBe("orgs/o/projectsV2/1/views");
  });

  test("adds variables to the environment of the command", async () => {
    const answer = await commandRunner("printenv", { BOARD_TEST: "yes" })(["BOARD_TEST"]);
    expect(answer.out).toContain("yes");
  });
});
