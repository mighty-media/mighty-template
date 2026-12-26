import type { Version } from "@repo/core";
import type { DocumentStore } from "./documents.ts";
import type { Settings } from "./settings.ts";

export interface RemoteStore {
  /** Must succeed when a version already exists. */
  push(versions: readonly Version[]): Promise<void>;
  /** Versions the server accepted after `cursor`, oldest first, one page at a time. */
  pull(cursor: number): Promise<RemotePage>;
}

export interface RemotePage {
  readonly versions: readonly Version[];
  /** Pass back to get what came after this page. */
  readonly cursor: number;
  readonly more: boolean;
}

/** The function takes at most 100 versions; a request body should also stay small. */
const PUSH_COUNT = 50;
const PUSH_CHARS = 500_000;

/** Splits pending versions so that one request never gets too big. */
export function toRequests(versions: readonly Version[]): Version[][] {
  const requests: Version[][] = [];
  let chars = 0;
  for (const version of versions) {
    const last = requests.at(-1);
    if (last && last.length < PUSH_COUNT && chars + version.content.length <= PUSH_CHARS) {
      last.push(version);
      chars += version.content.length;
    } else {
      requests.push([version]);
      chars = version.content.length;
    }
  }
  return requests;
}

export class SyncEngine {
  private running: Promise<SyncResult> | null = null;

  constructor(
    private readonly documents: DocumentStore,
    private readonly settings: Settings,
    private readonly remote: RemoteStore,
    private readonly ownerId: () => string,
  ) {}

  /** Concurrent calls share one run. */
  sync(): Promise<SyncResult> {
    this.running ??= this.run().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async run(): Promise<SyncResult> {
    const owner = this.ownerId();
    if (!owner) return { pushed: 0, pulled: 0 };

    let pushed = 0;
    for (let batch = await this.documents.pending(); batch.length > 0; ) {
      for (const request of toRequests(batch)) {
        await this.remote.push(request);
        for (const version of request) await this.documents.markSynced(version.id);
        pushed += request.length;
      }
      batch = await this.documents.pending();
    }

    const cursorKey = `sync_seq:${owner}`;
    let cursor = Number((await this.settings.get(cursorKey)) ?? 0);
    let pulled = 0;
    let more = true;
    while (more) {
      const page = await this.remote.pull(cursor);
      // The account may have changed while waiting for the network.
      if (this.ownerId() !== owner) break;
      pulled += await this.documents.receive(page.versions);
      cursor = page.cursor;
      more = page.more;
    }
    await this.settings.set(cursorKey, String(cursor));
    return { pushed, pulled };
  }
}

export interface SyncResult {
  readonly pushed: number;
  readonly pulled: number;
}
