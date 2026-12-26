/**
 * Prepares a fresh self-hosted Appwrite for the live tests through its console API: an account, a
 * team, a project, an API key and the web platform of the app.
 */

/**
 * The runtime the function is built with. Appwrite Cloud offers it; a self-hosted server must
 * list it in `_APP_FUNCTIONS_RUNTIMES`, which by default has no Rust.
 */
export const RUNTIME = "rust-1.99";

/** Switches a self-hosted server's runtime list to the one the function needs. */
export const enableRuntime = (settings: string): string =>
  settings.replace(/^_APP_FUNCTIONS_RUNTIMES=.*$/m, `_APP_FUNCTIONS_RUNTIMES="${RUNTIME}"`);

/** What `appwrite-deploy.ts` needs, nothing more. Keep in step with `deploy/.env.example`. */
export const KEY_SCOPES = [
  "functions.read",
  "functions.write",
  "execution.write",
  "users.read",
  "users.write",
];
const PROJECT_ID = "live";

export async function prepareProject(endpoint: string, request: typeof fetch = fetch) {
  let cookie = "";

  async function post<T>(path: string, body: unknown, headers?: Record<string, string>) {
    const response = await request(`${endpoint}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(cookie && { cookie }), ...headers },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      throw new Error(`POST ${path}: ${response.status} ${await response.text()}`);
    }
    const session = response.headers
      .getSetCookie()
      .map((value) => value.split(";")[0])
      .join("; ");
    if (session) cookie = session;
    return (await response.json()) as T;
  }

  // Throwaway credentials: the server lives only as long as the runner.
  const email = `ci-${crypto.randomUUID()}@example.com`;
  const password = crypto.randomUUID();
  await post("/account", { userId: "unique()", email, password });
  await post("/account/sessions/email", { email, password });
  const team = await post<{ $id: string }>("/teams", { teamId: "unique()", name: "CI" });
  await post("/projects", { projectId: PROJECT_ID, name: "Live tests", teamId: team.$id });
  // Keys and platforms belong to the project, which the console addresses in "admin" mode.
  const admin = { "x-appwrite-project": PROJECT_ID, "x-appwrite-mode": "admin" };
  const key = await post<{ secret: string }>(
    "/project/keys",
    { keyId: "unique()", name: "CI", scopes: KEY_SCOPES },
    admin,
  );
  await post(
    "/project/platforms/web",
    { platformId: "unique()", name: "App", hostname: "localhost" },
    admin,
  );
  return { project: PROJECT_ID, key: key.secret };
}
