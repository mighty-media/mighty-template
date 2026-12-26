import type { SqlDriver } from "./driver.ts";

/**
 * Append new entries, never edit released ones: installed apps have already run them.
 * Statements must be idempotent, two tabs may migrate at the same time.
 */
const MIGRATIONS: readonly (readonly string[])[] = [
  [
    // One row per version. `synced` doubles as the outbox, so no separate queue can drift.
    `CREATE TABLE IF NOT EXISTS versions (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      parent_id TEXT,
      merge_parent_id TEXT,
      owner_id TEXT NOT NULL,
      content TEXT NOT NULL,
      deleted INTEGER NOT NULL,
      device_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      synced INTEGER NOT NULL DEFAULT 0
    )`,
    "CREATE INDEX IF NOT EXISTS versions_document ON versions (document_id)",
    "CREATE INDEX IF NOT EXISTS versions_outbox ON versions (synced, owner_id)",
    "CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)",
    // Public content, separate from user data so that it can be replaced at any time.
    `CREATE TABLE IF NOT EXISTS chapters (
      book TEXT NOT NULL,
      number INTEGER NOT NULL,
      title TEXT NOT NULL,
      verses TEXT NOT NULL,
      PRIMARY KEY (book, number)
    )`,
  ],
];

export async function migrate(db: SqlDriver): Promise<void> {
  const [row] = await db.query<{ user_version: number }>("PRAGMA user_version");
  for (let next = Number(row?.user_version ?? 0); next < MIGRATIONS.length; next++) {
    const statements = (MIGRATIONS[next] ?? []).map((sql) => ({ sql }));
    await db.batch([...statements, { sql: `PRAGMA user_version = ${next + 1}` }]);
  }
}
