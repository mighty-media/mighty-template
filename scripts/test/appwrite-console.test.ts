import { describe, expect, test } from "bun:test";
import { enableRuntime, KEY_SCOPES, prepareProject, RUNTIME } from "../lib/appwrite-console.ts";

/** Answers like the console API and records every request. */
function fake(failing = "") {
  const calls: { path: string; headers: Record<string, string>; body: unknown }[] = [];
  const request = (async (url: string, init: RequestInit) => {
    const path = url.replace("http://appwrite/v1", "");
    calls.push({
      path,
      headers: init.headers as Record<string, string>,
      body: JSON.parse(String(init.body)),
    });
    if (path === failing) return new Response("no", { status: 401 });
    const headers = new Headers();
    if (path === "/account/sessions/email") headers.append("set-cookie", "a_session=abc; path=/");
    const answer = path === "/teams" ? { $id: "team1" } : { secret: "key1" };
    return new Response(JSON.stringify(answer), { headers });
  }) as unknown as typeof fetch;
  return { request, calls };
}

describe("appwrite console", () => {
  test("creates a project with a narrow key and the app's platform", async () => {
    const { request, calls } = fake();
    expect(await prepareProject("http://appwrite/v1", request)).toEqual({
      project: "live",
      key: "key1",
    });
    expect(calls.map((call) => call.path)).toEqual([
      "/account",
      "/account/sessions/email",
      "/teams",
      "/projects",
      "/project/keys",
      "/project/platforms/web",
    ]);
    // The session of the sign-in carries the later calls.
    expect(calls[2]?.headers.cookie).toBe("a_session=abc");
    expect(calls[3]?.body).toMatchObject({ teamId: "team1" });
    expect(calls[4]?.body).toMatchObject({ scopes: KEY_SCOPES });
    for (const call of calls.slice(4)) expect(call.headers["x-appwrite-mode"]).toBe("admin");
  });

  test("says which call failed", async () => {
    const { request } = fake("/teams");
    await expect(prepareProject("http://appwrite/v1", request)).rejects.toThrow("POST /teams: 401");
  });

  test("enables the runtime of the function in a server's settings", () => {
    const settings = '_APP_ENV=production\n_APP_FUNCTIONS_RUNTIMES="node-22"\n';
    expect(enableRuntime(settings)).toBe(
      `_APP_ENV=production\n_APP_FUNCTIONS_RUNTIMES="${RUNTIME}"\n`,
    );
  });
});
