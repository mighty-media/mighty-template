import type { SqlValue, Statement } from "../driver.ts";

export type Request =
  | { op: "query"; sql: string; params: readonly SqlValue[] }
  | { op: "batch"; statements: readonly Statement[] };

export type Response = { ok: true; rows: unknown[] } | { ok: false; error: string };
