/** Owns the SQLite database. Only the leader tab starts this worker. */
import sqlite3InitModule, { type Database } from "@sqlite.org/sqlite-wasm";
import type { Request, Response } from "./protocol.ts";

async function open(): Promise<{ db: Database; persistent: boolean }> {
  const sqlite = await sqlite3InitModule();
  try {
    // The "SAH pool" VFS needs no cross-origin isolation headers, so any static host works.
    const pool = await sqlite.installOpfsSAHPoolVfs({ name: "app" });
    return { db: new pool.OpfsSAHPoolDb("/app.sqlite"), persistent: true };
  } catch (error) {
    // Some private browsing modes have no OPFS. The app still works for this session.
    console.warn("Persistent storage unavailable, using memory", error);
    return { db: new sqlite.oo1.DB(":memory:"), persistent: false };
  }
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
