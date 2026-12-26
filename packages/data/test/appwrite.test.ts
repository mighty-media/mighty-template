import { afterEach, describe, expect, test } from "bun:test";
import { createAppwriteBackend } from "../src/appwrite.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

/** Answers like Appwrite and records the calls. */
function fakeAppwrite() {
  const calls: string[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    calls.push(`${init?.method ?? "GET"} ${url.pathname}`);
    const json = url.pathname.endsWith("/account")
      ? { $id: "u1", email: "a@example.org" }
      : url.pathname.endsWith("/executions")
        ? { responseStatusCode: 200, responseBody: '{"deleted":true}' }
        : {};
    return Response.json(json);
  }) as typeof fetch;
  return calls;
}

describe("appwrite backend", () => {
  const backend = () => createAppwriteBackend("https://appwrite.example.org/v1", "project");

  test("registers, signs in and returns the user", async () => {
    const calls = fakeAppwrite();
    expect(await backend().account.signIn("a@example.org", "password1", true)).toEqual({
      id: "u1",
      email: "a@example.org",
    });
    expect(calls).toEqual([
      "POST /v1/account",
      "POST /v1/account/sessions/email",
      "GET /v1/account",
    ]);
  });

  test("signs in without creating an account, signs out and deletes", async () => {
    const calls = fakeAppwrite();
    const { account } = backend();
    await account.signIn("a@example.org", "password1");
    await account.signOut();
    await account.delete();
    expect(calls).toEqual([
      "POST /v1/account/sessions/email",
      "GET /v1/account",
      "DELETE /v1/account/sessions/current",
      "POST /v1/functions/api/executions",
    ]);
  });
});
