/** Public, read-only content. It is shipped as packs and never goes through user sync. */
export interface Chapter {
  readonly book: string;
  readonly number: number;
  readonly title: string;
  readonly verses: readonly string[];
}

export interface ContentPack {
  /** Bump to make clients replace their local copy. */
  readonly version: number;
  readonly chapters: readonly Chapter[];
}

export interface ContentSource {
  listChapters(): Promise<Array<Pick<Chapter, "book" | "number" | "title">>>;
  getChapter(book: string, number: number): Promise<Chapter | null>;
}
