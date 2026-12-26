/**
 * The only thing a platform has to provide. Web uses SQLite WASM, Tauri uses native SQLite,
 * tests use `bun:sqlite`.
 *
 * There is deliberately no interactive transaction: an atomic `batch` is all we need, and it can
 * be sent across a worker, a browser tab or the Tauri bridge in one message.
 * Writes must be idempotent, because a batch is retried when the tab owning the database closes.
 */
export type SqlValue = string | number | null;

export interface Statement {
  readonly sql: string;
  readonly params?: readonly SqlValue[];
}

export interface SqlDriver {
  query<Row>(sql: string, params?: readonly SqlValue[]): Promise<Row[]>;
  batch(statements: readonly Statement[]): Promise<void>;
}
