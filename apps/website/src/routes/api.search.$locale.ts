import { createFileRoute, notFound } from "@tanstack/react-router";
import { createFromSource } from "fumadocs-core/search/server";
import { source } from "../lib/source";
import { isLocale, type Locale } from "../paraglide/runtime";

/** One index per language, so that a reader downloads only theirs. */
const index = (locale: Locale) =>
  createFromSource({
    ...source,
    // Without its languages the search builds one plain index of the pages given to it.
    _i18n: undefined,
    getPages: () => source.getPages(locale),
  });

export const Route = createFileRoute("/api/search/$locale")({
  server: {
    handlers: {
      GET: ({ params: { locale } }) => {
        if (!isLocale(locale)) throw notFound();
        return index(locale).staticGET();
      },
    },
  },
});
