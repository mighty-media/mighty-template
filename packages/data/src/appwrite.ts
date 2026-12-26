/** The `Backend` on Appwrite. Loaded on demand, so that apps without one do not ship the SDK. */
import { Account, Client, Functions, ID } from "appwrite";
import type { Backend } from "./backend.ts";
import { callApi, createFunctionRemote } from "./remote.ts";

export function createAppwriteBackend(endpoint: string, projectId: string): Backend {
  const client = new Client().setEndpoint(endpoint).setProject(projectId);
  const account = new Account(client);
  const functions = new Functions(client);
  return {
    account: {
      async signIn(email, password, register = false) {
        if (register) await account.create({ userId: ID.unique(), email, password });
        await account.createEmailPasswordSession({ email, password });
        const me = await account.get();
        return { id: me.$id, email: me.email };
      },
      async signOut() {
        await account.deleteSession({ sessionId: "current" });
      },
      async delete() {
        // The function removes the data and then the account itself.
        await callApi(functions, "/account/delete", {});
      },
    },
    sync: createFunctionRemote(functions),
  };
}
