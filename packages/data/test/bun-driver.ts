import { Database } from "bun:sqlite";
import type { SqlDriver } from "../src/driver.ts";

export function createBunDriver(): SqlDriver {
  const db = new Database(":memory:");
  return {
    async query<Row>(sql: string, params = [] as readonly (string | number | null)[]) {
      return db.query(sql).all(...params) as Row[];
    },
    async batch(statements) {
      db.transaction(() => {
        for (const { sql, params = [] } of statements) db.query(sql).run(...params);
      })();
    },
  };
}
