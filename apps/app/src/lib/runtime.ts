/** Client-only wiring of database, account and sync. Nothing here runs on the server. */
import { DocumentStore, LocalContent, migrate, Settings, SyncEngine } from "@repo/data";
import { createAppwriteRemote } from "@repo/data/appwrite";
import { createTauriDriver } from "@repo/data/tauri";
import { createWebDriver } from "@repo/data/web";
import { isTauri } from "@repo/platform";
import { Account, Client, Functions, ID, TablesDB } from "appwrite";
import pack from "../content/pack.json";
import { config } from "./config";

export interface User {
  readonly id: string;
  readonly email: string;
}

const listeners = new Set<() => void>();
let channel: BroadcastChannel | null = null;

/** Fires when local data changed, in this tab or another one. */
export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit(broadcast = true) {
  for (const listener of listeners) listener();
  if (broadcast) channel?.postMessage("changed");
}

async function create() {
  channel = new BroadcastChannel("app-changes");
  channel.onmessage = () => emit(false);

  const web = isTauri() ? null : createWebDriver();
  const db = web ?? createTauriDriver();
  await migrate(db);
  const settings = new Settings(db);
  const content = new LocalContent(db);
  await content.install(pack);
  if (web) void navigator.storage?.persist?.();

  // Cached so that a signed-in user sees their notes while offline.
  const cached = await settings.get("user");
  let user: User | null = cached ? JSON.parse(cached) : null;

  const documents = new DocumentStore(db, {
    deviceId: await settings.deviceId(),
    ownerId: () => user?.id ?? "",
    onChange: () => emit(),
  });

  const client = config.appwrite
    ? new Client().setEndpoint(config.appwrite.endpoint).setProject(config.appwrite.projectId)
    : null;
  const account = client && new Account(client);
  const engine =
    client &&
    new SyncEngine(
      documents,
      settings,
      createAppwriteRemote(new TablesDB(client)),
      () => user?.id ?? "",
    );

  async function setUser(next: User | null) {
    user = next;
    await settings.set("user", next ? JSON.stringify(next) : "");
    await documents.adoptAnonymous();
    emit();
  }

  const sync = async () => {
    if (!engine || !user || !navigator.onLine) return;
    // Offline and server errors are expected; unsent versions stay queued.
    await engine.sync().catch((error) => console.warn("Sync failed, will retry", error));
  };

  const requireAccount = () => {
    if (!account || !client) throw new Error("No backend is configured");
    return { account, client };
  };

  return {
    content,
    documents,
    settings,
    persistent: () => web?.persistent() ?? Promise.resolve(true),
    backend: !!client,
    user: () => user,
    sync,
    async signIn(email: string, password: string, register = false) {
      const { account } = requireAccount();
      if (register) await account.create({ userId: ID.unique(), email, password });
      await account.createEmailPasswordSession({ email, password });
      const me = await account.get();
      await setUser({ id: me.$id, email: me.email });
      await sync();
    },
    /** Notes stay on the device, hidden until the same user signs in again. */
    async signOut() {
      const { account } = requireAccount();
      await account.deleteSession({ sessionId: "current" });
      await setUser(null);
    },
    async deleteAccount() {
      const { client } = requireAccount();
      const execution = await new Functions(client).createExecution({
        functionId: "delete-account",
      });
      if (execution.responseStatusCode !== 200) throw new Error("The account was not deleted");
      const id = user?.id;
      await setUser(null);
      if (id) await documents.forget(id);
    },
  };
}

export type Runtime = Awaited<ReturnType<typeof create>>;

let runtime: Promise<Runtime> | null = null;

export function getRuntime(): Promise<Runtime> {
  runtime ??= create();
  return runtime;
}
