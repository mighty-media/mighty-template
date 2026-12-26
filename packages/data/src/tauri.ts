import { invoke } from "@tauri-apps/api/core";
import type { SqlDriver, SqlValue, Statement } from "./driver.ts";

/**
 * Native SQLite through our own commands (`src-tauri/src/db.rs`). The official SQL plugin runs on
 * a connection pool, so it cannot guarantee that a batch is atomic.
 */
export function createTauriDriver(): SqlDriver {
  return {
    query: <Row>(sql: string, params: readonly SqlValue[] = []) =>
      invoke<Row[]>("db_query", { sql, params }),
    batch: (statements: readonly Statement[]) =>
      invoke<void>("db_batch", {
        statements: statements.map(({ sql, params = [] }) => ({ sql, params })),
      }),
  };
}
