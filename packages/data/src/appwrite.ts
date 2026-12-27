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

async function translated<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (error) {
    const known = error instanceof AppwriteException ? ACCOUNT_ERRORS[error.type] : undefined;
    // `fetch` fails with a TypeError when the server cannot be reached.
    const code = known ?? (error instanceof TypeError ? "offline" : "unknown");
    throw new AccountError(code, { cause: error });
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
