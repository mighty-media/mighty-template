/** Client-only wiring of database, account and sync. Nothing here runs on the server. */
import { DocumentStore, LocalContent, migrate, Settings, SyncEngine, type User } from "@repo/data";
import { createTauriDriver } from "@repo/data/tauri";
import { createWebDriver } from "@repo/data/web";
import { isTauri } from "@repo/platform";
import pack from "../content/pack.json";
import { config } from "./config";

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

  // The SDK is loaded only for apps with a backend, which keeps the first page light.
  const backend = config.appwrite
    ? (await import("@repo/data/appwrite")).createAppwriteBackend(
        config.appwrite.endpoint,
        config.appwrite.projectId,
      )
    : null;
  const engine = backend && new SyncEngine(documents, settings, backend.sync, () => user?.id ?? "");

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
    if (!backend) throw new Error("No backend is configured");
    return backend.account;
  };

  return {
    content,
    documents,
    settings,
    persistent: () => web?.persistent() ?? Promise.resolve(true),
    backend: !!backend,
    user: () => user,
    sync,
    async signIn(email: string, password: string, register = false) {
      await setUser(await requireAccount().signIn(email, password, register));
      await sync();
    },
    /** Notes stay on the device, hidden until the same user signs in again. */
    async signOut() {
      await requireAccount().signOut();
      await setUser(null);
    },
    async deleteAccount() {
      await requireAccount().delete();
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
