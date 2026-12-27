import { createFileRoute } from "@tanstack/react-router";
import { address } from "../lib/site";
import { source, translationsOf } from "../lib/source";
import { baseLocale, type Locale, locales } from "../paraglide/runtime";

// Addresses come from constants of this repository and file names of our pages, never input, so
// nothing needs escaping.
const entries = (path: string, translations: readonly Locale[]) => {
  const links = [...translations, "x-default" as const]
    .map((language) => {
      const href = address(path, language === "x-default" ? baseLocale : language);
      // nosemgrep
      return `<xhtml:link rel="alternate" hreflang="${language}" href="${href}"/>`;
    })
    .join("");
  // nosemgrep
  return translations.map((language) => `<url><loc>${address(path, language)}</loc>${links}</url>`);
};

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: () => {
        const urls = [
          ...entries("/", locales),
          ...source
            .getPages(baseLocale)
            .flatMap((page) => entries(page.url, translationsOf(page.slugs))),
        ].join("");
        return new Response(
          // nosemgrep
          `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${urls}</urlset>`,
          { headers: { "content-type": "application/xml" } },
        );
      },
    },
  },
});
