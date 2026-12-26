import { afterAll, describe, expect, test } from "bun:test";
import { enableRuntime, isUp, prepareProject, RUNTIME } from "../lib/appwrite-console.ts";

interface Call {
  path: string;
  headers: Headers;
  body: Record<string, unknown>;
}

const servers: ReturnType<typeof Bun.serve>[] = [];
afterAll(() => {
  for (const server of servers) server.stop(true);
});

/** Answers like Appwrite's console API and records every request the SDK sends. */
function fake(failing = "", stalling = "") {
  const calls: Call[] = [];
  const server = Bun.serve({
    port: 0,
    async fetch(request) {
      const path = new URL(request.url).pathname.replace("/v1", "");
      const body = request.method === "POST" ? await request.json() : {};
      calls.push({ path, headers: request.headers, body });
      if (path === stalling) await new Promise(() => {});
      if (path === failing) return Response.json({ message: `no ${path}` }, { status: 401 });
      const headers = new Headers();
      if (path === "/account/sessions/email") headers.append("set-cookie", "a_session=abc; path=/");
      return Response.json({ $id: "team1", secret: "key1" }, { headers });
    },
  });
  servers.push(server);
  return { endpoint: `http://localhost:${server.port}/v1`, calls };
}

describe("appwrite console", () => {
  test("creates a project with a narrow key and the app's platform", async () => {
    const { endpoint, calls } = fake();
    expect(await prepareProject(endpoint)).toEqual({ project: "live", key: "key1" });
    expect(calls.map((call) => call.path)).toEqual([
      "/account",
      "/account/sessions/email",
      "/teams",
      "/organization/projects",
      "/project/keys/ephemeral",
      "/project/platforms/web",
    ]);
    // The session of the sign-in carries the later calls.
    for (const call of calls.slice(2)) expect(call.headers.get("cookie")).toBe("a_session=abc");
    expect(calls[3]?.headers.get("x-appwrite-organization")).toBe("team1");
    // Spelled out, so that a broader key does not pass unnoticed.
    expect(calls[4]?.body.scopes).toEqual([
      "functions.read",
      "functions.write",
      "execution.write",
      "users.read",
      "users.write",
    ]);
    for (const call of calls.slice(4)) {
      expect(call.headers.get("x-appwrite-project")).toBe("live");
      expect(call.headers.get("x-appwrite-mode")).toBe("admin");
    }
  });

  test.each(["/account/sessions/email", "/teams"])("says why %s failed", async (path) => {
    const { endpoint } = fake(path);
    await expect(prepareProject(endpoint)).rejects.toThrow(`no ${path}`);
  });

  test("gives up on a sign-in that stalls", async () => {
    const { endpoint } = fake("", "/account/sessions/email");
    await expect(prepareProject(endpoint, 100)).rejects.toThrow("timed out");
  });

  test("knows whether the server answers", async () => {
    expect(await isUp(fake().endpoint)).toBe(true);
    expect(await isUp(fake("/locale").endpoint)).toBe(false);
  });

  test("enables the runtime of the function in a server's settings", () => {
    const settings = '_APP_ENV=production\n_APP_FUNCTIONS_RUNTIMES="node-22"\n';
    expect(enableRuntime(settings)).toBe(
      `_APP_ENV=production\n_APP_FUNCTIONS_RUNTIMES="${RUNTIME}"\n`,
    );
  });
});
