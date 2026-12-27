/**
 * Which language the app speaks: what the user chose, else the browser's or device's, else
 * English. On the server the cookie and the request headers decide. In the browser the page
 * already says it: the server wrote it, or `LANGUAGE_SCRIPT` set it on a page made for nobody.
 */
import {
  LANGUAGE_KEY,
  languageScript,
  parseAcceptLanguage,
  readCookie,
  resolveLanguage,
  UNLOCALIZED_ATTRIBUTE,
} from "@repo/core";
import { saveLanguage } from "@repo/ui/language";
import { useHydrated, useRouter } from "@tanstack/react-router";
import {
  baseLocale,
  defineCustomClientStrategy,
  defineCustomServerStrategy,
  getTextDirection,
  isLocale,
  locales,
} from "../paraglide/runtime";

defineCustomServerStrategy("custom-choice", {
  getLocale: (request) =>
    resolveLanguage(
      readCookie(request?.headers.get("cookie"), LANGUAGE_KEY),
      parseAcceptLanguage(request?.headers.get("accept-language")),
      locales,
      baseLocale,
    ),
});

defineCustomClientStrategy("custom-choice", {
  getLocale: () => {
    const { lang } = document.documentElement;
    return isLocale(lang) ? lang : undefined;
  },
  // Choosing a language loads the page again, see `changeLanguage`.
  setLocale: () => {},
});

export const LANGUAGE_SCRIPT = languageScript(
  Object.fromEntries(locales.map((code) => [code, getTextDirection(code)])),
  baseLocale,
);

export function changeLanguage(language: string): void {
  saveLanguage(language);
  location.reload();
}

/**
 * Whether this page was made for nobody in particular: the shell of the installed and the
 * offline app, which is built once and filled in the browser.
 */
export function useUnlocalizedPage(): boolean {
  const router = useRouter();
  return typeof document === "undefined"
    ? router.isShell()
    : document.documentElement.hasAttribute(UNLOCALIZED_ATTRIBUTE);
}

/** False while such a page waits for the app, so that it never shows the wrong language. */
export function useTextReady(): boolean {
  const unlocalized = useUnlocalizedPage();
  return useHydrated() || !unlocalized;
}
