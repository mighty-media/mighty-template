import type { Version } from "@repo/core";
import type { DocumentStore } from "./documents.ts";
import type { Settings } from "./settings.ts";

export interface RemoteStore {
  /** Must succeed when the version already exists. */
  push(version: Version): Promise<void>;
  /** Versions the server accepted at or after `since`, one page at a time. */
  pull(since: number, after: string | null): Promise<RemotePage>;
}

export interface RemotePage {
  readonly versions: readonly Version[];
  /** Server receive time of the last row. */
  readonly receivedAt: number;
  /** Cursor for the next page, `null` when done. */
  readonly next: string | null;
}

/**
 * Rows can become visible slightly out of order when several devices write at once. Re-reading a
 * few minutes costs little, because receiving a known version does nothing.
 */
export const PULL_OVERLAP_MS = 5 * 60_000;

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
      for (const version of batch) {
        await this.remote.push(version);
        await this.documents.markSynced(version.id);
        pushed++;
      }
      batch = await this.documents.pending();
    }

    const cursorKey = `sync_cursor:${owner}`;
    let cursor = Number((await this.settings.get(cursorKey)) ?? 0);
    const since = Math.max(0, cursor - PULL_OVERLAP_MS);
    let pulled = 0;
    let after: string | null = null;
    do {
      const page = await this.remote.pull(since, after);
      // The account may have changed while waiting for the network.
      if (this.ownerId() !== owner) break;
      pulled += await this.documents.receive(page.versions);
      cursor = Math.max(cursor, page.receivedAt);
      after = page.next;
    } while (after);
    await this.settings.set(cursorKey, String(cursor));
    return { pushed, pulled };
  }
}

export interface SyncResult {
  readonly pushed: number;
  readonly pulled: number;
}
