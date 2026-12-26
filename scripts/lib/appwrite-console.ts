/**
 * Prepares a fresh self-hosted Appwrite for the live tests, the way its console would: an account,
 * a team, a project, an API key and the web platform of the app.
 */
import {
  Account,
  Client,
  ID,
  Locale,
  Organization,
  Project,
  ProjectKeyScopes,
  Teams,
} from "node-appwrite";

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
  ProjectKeyScopes.FunctionsRead,
  ProjectKeyScopes.FunctionsWrite,
  ProjectKeyScopes.ExecutionWrite,
  ProjectKeyScopes.UsersRead,
  ProjectKeyScopes.UsersWrite,
];
/** The longest Appwrite allows, and longer than any CI job that uses the key. */
const KEY_SECONDS = 3600;
const PROJECT_ID = "live";
/** A server that answers at all signs in within seconds; without a limit a stall hangs the job. */
const SIGN_IN_TIMEOUT_MS = 30_000;

const connect = (endpoint: string, project: string) =>
  new Client().setEndpoint(endpoint).setProject(project);

/** Whether the server answers yet. Asks for something that needs neither account nor key. */
export const isUp = (endpoint: string): Promise<boolean> =>
  new Locale(connect(endpoint, "console")).get().then(
    () => true,
    () => false,
  );

/**
 * The one call without the SDK: `node-appwrite` hands back the body of an answer, but the console
 * signs its user in with a cookie, which only the headers carry.
 */
async function signIn(
  endpoint: string,
  email: string,
  password: string,
  timeout: number,
): Promise<string> {
  const response = await fetch(`${endpoint}/account/sessions/email`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-appwrite-project": "console" },
    body: JSON.stringify({ email, password }),
    signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) throw new Error(`Sign-in: ${response.status} ${await response.text()}`);
  return response.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");
}

export async function prepareProject(endpoint: string, signInTimeout = SIGN_IN_TIMEOUT_MS) {
  // Throwaway credentials: the server lives only as long as the runner.
  const email = `ci-${crypto.randomUUID()}@example.com`;
  const password = crypto.randomUUID();
  await new Account(connect(endpoint, "console")).create({ userId: ID.unique(), email, password });
  const cookie = await signIn(endpoint, email, password, signInTimeout);
  const owner = connect(endpoint, "console").addHeader("cookie", cookie);

  const team = await new Teams(owner).create({ teamId: ID.unique(), name: "CI" });
  await new Organization(owner.setOrganization(team.$id)).createProject({
    projectId: PROJECT_ID,
    name: "Live tests",
  });
  // Keys and platforms belong to the project, which the console addresses in "admin" mode.
  const admin = new Project(
    connect(endpoint, PROJECT_ID).addHeader("cookie", cookie).addHeader("x-appwrite-mode", "admin"),
  );
  const key = await admin.createEphemeralKey({ scopes: KEY_SCOPES, duration: KEY_SECONDS });
  await admin.createWebPlatform({ platformId: ID.unique(), name: "App", hostname: "localhost" });
  return { project: PROJECT_ID, key: key.secret };
}
