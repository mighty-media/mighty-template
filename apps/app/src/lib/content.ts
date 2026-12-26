/**
 * The core idea of the template: one route, two sources. The web server renders public content
 * for search engines; browsers and the native app read the same content from local SQLite.
 */
import { createIsomorphicFn } from "@tanstack/react-start";
import pack from "../content/pack.json";
import { getRuntime } from "./runtime";

const find = (book: string, number: number) =>
  pack.chapters.find((c) => c.book === book && c.number === number) ?? null;

export const loadChapter = createIsomorphicFn()
  .server(async (book: string, number: number) => find(book, number))
  .client(async (book: string, number: number) =>
    (await getRuntime()).content.getChapter(book, number),
  );

export const loadChapterList = createIsomorphicFn()
  .server(async () => pack.chapters.map(({ book, number, title }) => ({ book, number, title })))
  .client(async () => (await getRuntime()).content.listChapters());
