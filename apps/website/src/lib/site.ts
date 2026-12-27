import { alternates } from "@repo/core";
import app from "../../../../app.config.json";
import { baseLocale, getLocale, type Locale, locales, localizeHref } from "../paraglide/runtime";

export const site = app;

/** The full address of a page in a language. `path` is the address without a language. */
export const address = (path: string, locale: Locale) =>
  `${site.websiteUrl}${localizeHref(path, { locale })}`;

/**
 * The head of a page. `translations` are the languages it has a text in: in the others it shows
 * the base text, which search engines are to find at the base address only.
 */
export function seo(
  title: string,
  description: string,
  path: string,
  translations: readonly Locale[] = locales,
) {
  const locale = getLocale();
  const translated = translations.includes(locale);
  const canonical = address(path, translated ? locale : baseLocale);
  return {
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:url", content: canonical },
    ],
    links: [
      { rel: "canonical", href: canonical },
      ...(translated
        ? alternates(translations, baseLocale, (code) => address(path, code)).map((link) => ({
            rel: "alternate",
            ...link,
          }))
        : []),
    ],
  };
}
