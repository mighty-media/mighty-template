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
import { readLanguage, saveLanguage } from "@repo/ui/language";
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
  if (!isLocale(language)) return;
  saveLanguage(language);
  location.reload();
}

/** Set once per tab, so that a server that never sees the cookie cannot cause a loop. */
const RELOADED = "lang-reloaded";

/**
 * Writes the saved choice again on every start, because Safari keeps a cookie that a script wrote
 * for a week only. If the cookie was gone, the server has rendered the browser's language: the
 * page is loaded once more, now with the choice.
 */
export function restoreChoice(): void {
  const chosen = readLanguage();
  if (!chosen) return;
  saveLanguage(chosen);
  const rendered = document.documentElement.lang;
  if (!isLocale(chosen) || chosen === rendered) return;
  // Without the cookie the server would render the same again.
  if (readCookie(document.cookie, LANGUAGE_KEY) !== chosen) return;
  try {
    if (sessionStorage.getItem(RELOADED)) return;
    sessionStorage.setItem(RELOADED, "yes");
  } catch {
    return;
  }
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
