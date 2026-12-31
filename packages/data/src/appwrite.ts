/** The `Backend` on Appwrite. Loaded on demand, so that apps without one do not ship the SDK. */
import { Account, AppwriteException, Client, Functions, ID } from "appwrite";
import { AccountError, type AccountErrorCode, type Backend } from "./backend.ts";
import { callApi, createFunctionRemote } from "./remote.ts";

/** Appwrite's error types that a user can act on. */
const ACCOUNT_ERRORS: Record<string, AccountErrorCode> = {
  user_invalid_credentials: "credentials",
  user_already_exists: "exists",
  user_email_already_exists: "exists",
  general_rate_limit_exceeded: "rate_limit",
};

/**
 * What `fetch` says when the server cannot be reached: Chromium, Firefox, Safari and the server
 * runtimes each use their own words. Any other TypeError is a fault, not a bad connection.
 */
const UNREACHABLE = /^(failed to fetch|networkerror|load failed|fetch failed)/i;

async function translated<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (error) {
    const known = error instanceof AppwriteException ? ACCOUNT_ERRORS[error.type] : undefined;
    const offline = error instanceof TypeError && UNREACHABLE.test(error.message);
    throw new AccountError(known ?? (offline ? "offline" : "unknown"), { cause: error });
  }
}

export function createAppwriteBackend(endpoint: string, projectId: string): Backend {
  const client = new Client().setEndpoint(endpoint).setProject(projectId);
  const account = new Account(client);
  const functions = new Functions(client);
  return {
    account: {
      signIn: (email, password, register = false) =>
        translated(async () => {
          if (register) await account.create({ userId: ID.unique(), email, password });
          await account.createEmailPasswordSession({ email, password });
          const me = await account.get();
          return { id: me.$id, email: me.email };
        }),
      signOut: () =>
        translated(async () => {
          await account.deleteSession({ sessionId: "current" });
        }),
      // The function removes the data and then the account itself.
      delete: () =>
        translated(async () => {
          await callApi(functions, "/account/delete", {});
        }),
    },
    sync: createFunctionRemote(functions),
  };
}
