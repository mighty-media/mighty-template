import type { Chapter, ContentPack, ContentSource } from "@repo/core";
import type { SqlDriver } from "./driver.ts";

interface ChapterRow {
  book: string;
  number: number;
  title: string;
  verses: string;
}

/** Public content read from the local database. */
export class LocalContent implements ContentSource {
  constructor(private readonly db: SqlDriver) {}

  /** Replaces the local content when the pack is newer. */
  async install(pack: ContentPack): Promise<void> {
    if ((await this.installedVersion()) >= pack.version) return;
    await this.db.batch([
      { sql: "DELETE FROM chapters" },
      ...pack.chapters.map((c) => ({
        sql: "INSERT OR REPLACE INTO chapters (book, number, title, verses) VALUES (?, ?, ?, ?)",
        params: [c.book, c.number, c.title, JSON.stringify(c.verses)],
      })),
      {
        sql: "INSERT OR REPLACE INTO settings (key, value) VALUES ('content_version', ?)",
        params: [String(pack.version)],
      },
    ]);
  }

  async installedVersion(): Promise<number> {
    const [row] = await this.db.query<{ value: string }>(
      "SELECT value FROM settings WHERE key = 'content_version'",
    );
    return Number(row?.value ?? 0);
  }

  async listChapters() {
    return this.db.query<Pick<Chapter, "book" | "number" | "title">>(
      "SELECT book, number, title FROM chapters ORDER BY rowid",
    );
  }

  async getChapter(book: string, number: number): Promise<Chapter | null> {
    const [row] = await this.db.query<ChapterRow>(
      "SELECT * FROM chapters WHERE book = ? AND number = ?",
      [book, number],
    );
    return row ? { ...row, verses: JSON.parse(row.verses) } : null;
  }
}
