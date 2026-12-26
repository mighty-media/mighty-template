/** Applies `appwrite/migrations` to `DATABASE_URL`. Safe to run again. */
import { readdir } from "node:fs/promises";
import { SQL } from "bun";
import { pendingMigrations } from "./lib/database.ts";

const directory = new URL("../appwrite/migrations/", import.meta.url);

export async function migrate(url: string): Promise<void> {
  const sql = new SQL(url, { max: 1 });
  try {
    await sql`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY)`;
    const rows: { name: string }[] = await sql`SELECT name FROM schema_migrations`;
    const applied = new Set(rows.map((row) => row.name));
    for (const name of pendingMigrations(await readdir(directory), applied)) {
      const statements = await Bun.file(new URL(name, directory)).text();
      // All or nothing, so that a failed file can simply be run again.
      await sql.begin(async (tx) => {
        await tx.unsafe(statements);
        await tx`INSERT INTO schema_migrations (name) VALUES (${name})`;
      });
      console.log(`applied ${name}`);
    }
  } finally {
    await sql.close();
  }
}

if (import.meta.main) {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("Set DATABASE_URL");
    process.exit(1);
  }
  await migrate(url);
}
