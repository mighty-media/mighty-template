import { compareVersions, type DocumentState, resolveDocument, type Version } from "@repo/core";
import type { SqlDriver, Statement } from "./driver.ts";

interface Row {
  id: string;
  document_id: string;
  kind: string;
  parent_id: string | null;
  merge_parent_id: string | null;
  owner_id: string;
  content: string;
  deleted: number;
  device_id: string;
  created_at: number;
}

const toVersion = (row: Row): Version => ({
  id: row.id,
  documentId: row.document_id,
  kind: row.kind,
  parentId: row.parent_id,
  mergeParentId: row.merge_parent_id,
  ownerId: row.owner_id,
  content: row.content,
  deleted: row.deleted === 1,
  deviceId: row.device_id,
  createdAt: row.created_at,
});

const insert = (v: Version, synced: boolean): Statement => ({
  // A version never changes, so an existing id only needs its sync flag raised.
  sql: `INSERT INTO versions (id, document_id, kind, parent_id, merge_parent_id, owner_id, content, deleted, device_id, created_at, synced)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (id) DO UPDATE SET synced = max(synced, excluded.synced)`,
  params: [
    v.id,
    v.documentId,
    v.kind,
    v.parentId,
    v.mergeParentId,
    v.ownerId,
    v.content,
    v.deleted ? 1 : 0,
    v.deviceId,
    v.createdAt,
    synced ? 1 : 0,
  ],
});

export interface StoreContext {
  readonly deviceId: string;
  /** Signed-in user, or an empty string. Read on every call so sign-in takes effect at once. */
  readonly ownerId: () => string;
  readonly now?: () => number;
  /** Called after local or remote versions were written. */
  readonly onChange?: () => void;
}

export class DocumentStore {
  constructor(
    private readonly db: SqlDriver,
    private readonly context: StoreContext,
  ) {}

  async history(documentId: string): Promise<Version[]> {
    const rows = await this.db.query<Row>(
      "SELECT * FROM versions WHERE document_id = ? AND owner_id = ?",
      [documentId, this.context.ownerId()],
    );
    return rows.map(toVersion).sort(compareVersions);
  }

  async get(documentId: string): Promise<DocumentState | null> {
    return resolveDocument(await this.history(documentId));
  }

  /**
   * All documents of one kind that are not deleted, most recently created first. Not by last edit:
   * an item must not jump around in the list while someone is typing in it.
   */
  async list(kind: string): Promise<DocumentState[]> {
    const owner = this.context.ownerId();
    // SQLite picks the heads itself: every save adds a version, and reading the whole history
    // into JavaScript on each change would grow with every edit ever made.
    const rows = await this.db.query<Row & { first_created_at: number }>(
      `SELECT v.*, d.first_created_at FROM versions v
       JOIN (SELECT document_id, min(created_at) AS first_created_at FROM versions
             WHERE kind = ? AND owner_id = ? GROUP BY document_id) d USING (document_id)
       WHERE v.owner_id = ? AND v.id NOT IN (
         SELECT parent_id FROM versions WHERE owner_id = ? AND parent_id IS NOT NULL
         UNION ALL
         SELECT merge_parent_id FROM versions WHERE owner_id = ? AND merge_parent_id IS NOT NULL)
       ORDER BY d.first_created_at DESC, v.document_id`,
      [kind, owner, owner, owner, owner],
    );
    const byDocument = new Map<string, Version[]>();
    for (const row of rows) {
      const list = byDocument.get(row.document_id);
      if (list) list.push(toVersion(row));
      else byDocument.set(row.document_id, [toVersion(row)]);
    }
    return [...byDocument.values()]
      .map((versions) => resolveDocument(versions))
      .filter((state): state is DocumentState => state !== null && !state.current.deleted);
  }

  /** Writes a new version on top of the current one and settles any open conflict. */
  async save(documentId: string, kind: string, content: string, deleted = false): Promise<Version> {
    const state = await this.get(documentId);
    // A version has two parents at most; further conflicts are settled by later saves.
    const [loser] = state?.conflicts ?? [];
    const now = (this.context.now ?? Date.now)();
    const version: Version = {
      id: crypto.randomUUID(),
      documentId,
      kind,
      parentId: state?.current.id ?? null,
      mergeParentId: loser?.id ?? null,
      ownerId: this.context.ownerId(),
      content,
      deleted,
      deviceId: this.context.deviceId,
      // Never older than its parent, even when this device's clock runs behind.
      createdAt: Math.max(now, (state?.current.createdAt ?? 0) + 1),
    };
    await this.db.batch([insert(version, false)]);
    this.context.onChange?.();
    return version;
  }

  async remove(documentId: string): Promise<void> {
    const state = await this.get(documentId);
    if (state) await this.save(documentId, state.current.kind, state.current.content, true);
  }

  /** Restoring copies an old state forward, so the restore itself can be undone. */
  async restore(versionId: string): Promise<Version | null> {
    const [row] = await this.db.query<Row>("SELECT * FROM versions WHERE id = ? AND owner_id = ?", [
      versionId,
      this.context.ownerId(),
    ]);
    if (!row) return null;
    return this.save(row.document_id, row.kind, row.content);
  }

  /** Versions of the signed-in user that the server does not have yet, oldest first. */
  async pending(limit = 100): Promise<Version[]> {
    const owner = this.context.ownerId();
    if (!owner) return [];
    const rows = await this.db.query<Row>(
      "SELECT * FROM versions WHERE synced = 0 AND owner_id = ? ORDER BY created_at LIMIT ?",
      [owner, limit],
    );
    return rows.map(toVersion);
  }

  async markSynced(id: string): Promise<void> {
    await this.db.batch([{ sql: "UPDATE versions SET synced = 1 WHERE id = ?", params: [id] }]);
  }

  async receive(versions: readonly Version[]): Promise<number> {
    if (versions.length === 0) return 0;
    const known = await this.countKnown(versions.map((v) => v.id));
    await this.db.batch(versions.map((v) => insert(v, true)));
    const added = versions.length - known;
    if (added > 0) this.context.onChange?.();
    return added;
  }

  /** Hands data written before the first sign-in to the account. */
  async adoptAnonymous(): Promise<void> {
    const owner = this.context.ownerId();
    if (!owner) return;
    await this.db.batch([
      { sql: "UPDATE versions SET owner_id = ? WHERE owner_id = ''", params: [owner] },
    ]);
    this.context.onChange?.();
  }

  /** Removes one user's data from this device, for account deletion. */
  async forget(ownerId: string): Promise<void> {
    await this.db.batch([{ sql: "DELETE FROM versions WHERE owner_id = ?", params: [ownerId] }]);
    this.context.onChange?.();
  }

  /** Only looks up the incoming ids, so it stays cheap however large the history is. */
  private async countKnown(ids: readonly string[]): Promise<number> {
    const [row] = await this.db.query<{ n: number }>(
      `SELECT count(*) AS n FROM versions WHERE id IN (${ids.map(() => "?").join(", ")})`,
      ids,
    );
    return Number(row?.n ?? 0);
  }
}
