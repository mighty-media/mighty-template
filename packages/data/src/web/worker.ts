/** Owns the SQLite database. Only the leader tab starts this worker. */
import sqlite3InitModule, { type Database } from "@sqlite.org/sqlite-wasm";
import type { Request, Response } from "./protocol.ts";

/** The files SQLite may hold at once: the database, its journal and temporary files. */
const STORAGE_SLOTS = 6;

async function open(): Promise<{ db: Database; persistent: boolean }> {
  const sqlite = await sqlite3InitModule();
  let failure: unknown;
  // After a leader tab closes, the browser may need a moment to release its file handles.
  // Giving up too early would silently continue with an empty in-memory database.
  for (let attempt = 0; attempt < 50; attempt++) {
    try {
      // The "SAH pool" VFS needs no cross-origin isolation headers, so any static host works.
      // Without this flag every retry would get the first failure again. The library supports
      // it, but its type declarations leave it out.
      const options = { name: "app", forceReinitIfPreviouslyFailed: true };
      const pool = await sqlite.installOpfsSAHPoolVfs(options);
      // The library creates its slots only when there are none. A first start that was
      // interrupted leaves too few, and every later one would fail with "SAH pool is full".
      await pool.reserveMinimumCapacity(STORAGE_SLOTS);
      return { db: new pool.OpfsSAHPoolDb("/app.sqlite"), persistent: true };
    } catch (error) {
      failure = error;
      // Without OPFS access there is nothing to wait for.
      if (!navigator.storage?.getDirectory || (error as Error).name === "SecurityError") break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  // Some private browsing modes have no OPFS. The app still works for this session.
  console.warn("Persistent storage unavailable, using memory", failure);
  return { db: new sqlite.oo1.DB(":memory:"), persistent: false };
}

function run(db: Database, request: Request): unknown[] {
  const exec = (sql: string, bind: readonly unknown[] = []) =>
    db.exec({
      sql,
      bind: bind.length > 0 ? (bind as never) : undefined,
      rowMode: "object",
      returnValue: "resultRows",
    }) as unknown[];
  if (request.op === "query") return exec(request.sql, request.params);
  db.transaction(() => {
    for (const statement of request.statements) exec(statement.sql, statement.params);
  });
  return [];
}

const opened = open();

self.onmessage = async (event: MessageEvent<{ id: number; request: Request }>) => {
  const { id, request } = event.data;
  let response: Response;
  try {
    response = { ok: true, rows: run((await opened).db, request) };
  } catch (error) {
    response = { ok: false, error: String(error) };
  }
  self.postMessage({ id, response });
};

opened.then(({ persistent }) => self.postMessage({ ready: true, persistent }));
