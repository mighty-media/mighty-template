import type { SqlDriver } from "./driver.ts";

/** Device-local key/value pairs. Never synced. */
export class Settings {
  constructor(private readonly db: SqlDriver) {}

  async get(key: string): Promise<string | null> {
    const [row] = await this.db.query<{ value: string }>(
      "SELECT value FROM settings WHERE key = ?",
      [key],
    );
    return row?.value ?? null;
  }

  async set(key: string, value: string): Promise<void> {
    await this.db.batch([
      {
        sql: "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
        params: [key, value],
      },
    ]);
  }

  /** Stable id of this installation, created on first use. */
  async deviceId(): Promise<string> {
    await this.db.batch([
      {
        sql: "INSERT OR IGNORE INTO settings (key, value) VALUES ('device_id', ?)",
        params: [crypto.randomUUID()],
      },
    ]);
    return (await this.get("device_id")) as string;
  }
}
