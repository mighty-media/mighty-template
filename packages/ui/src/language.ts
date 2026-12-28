/**
 * The language a visitor chose. In local storage, because it must be readable before the first
 * paint (native apps have no cookies), and in a cookie, so that the server renders in it.
 */
import { LANGUAGE_KEY, readCookie } from "@repo/core";

/** As long as browsers keep a cookie. */
const MAX_AGE = 400 * 24 * 60 * 60;

export function readLanguage(): string | undefined {
  try {
    const stored = localStorage.getItem(LANGUAGE_KEY);
    if (stored) return stored;
  } catch {
    // Storage is blocked; the cookie may still be there.
  }
  return readCookie(document.cookie, LANGUAGE_KEY);
}

export function saveLanguage(language: string): void {
  try {
    localStorage.setItem(LANGUAGE_KEY, language);
  } catch {
    // Storage is blocked; the cookie still keeps the choice.
  }
  const secure = location.protocol === "https:" ? "; secure" : "";
  // biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API is missing in Safari and Firefox.
  document.cookie = `${LANGUAGE_KEY}=${language}; path=/; max-age=${MAX_AGE}; samesite=lax${secure}`;
}
