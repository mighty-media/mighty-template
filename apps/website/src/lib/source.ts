import { defineI18n } from "fumadocs-core/i18n";
import { loader } from "fumadocs-core/source";
import { baseLocale, type Locale, locales } from "../paraglide/runtime";
import { docs } from "./docs";

/** A page without a translation (`name.de.mdx`) shows the text of the base language. */
const i18n = defineI18n({
  languages: [...locales],
  defaultLanguage: baseLocale,
  // The router adds the language to every address.
  hideLocale: "always",
});

/** Page tree and metadata. Server side only: used at build time for prerendering and search. */
export const source = loader({ source: docs.toFumadocsSource(), baseUrl: "/docs", i18n });

/** The languages in which a page has a text of its own. */
export const translationsOf = (slugs: string[]): Locale[] =>
  locales.filter(
    (locale) =>
      locale === baseLocale ||
      source
        .getPage(slugs, locale)
        ?.path.replace(/\.mdx?$/, "")
        .endsWith(`.${locale}`),
  );
