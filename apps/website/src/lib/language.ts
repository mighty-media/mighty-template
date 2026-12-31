/** The language of the website: the address says it, and a visitor's choice decides where to go. */
import { redirectScript } from "@repo/core";
import { saveLanguage } from "@repo/ui/language";
import { baseLocale, deLocalizeHref, isLocale, locales, localizeHref } from "../paraglide/runtime";

/** For addresses without a language: takes visitors to theirs before anything is painted. */
export const REDIRECT_SCRIPT = redirectScript(locales, baseLocale);

export function changeLanguage(language: string): void {
  if (!isLocale(language)) return;
  saveLanguage(language);
  const { pathname, search, hash } = location;
  location.assign(localizeHref(deLocalizeHref(pathname), { locale: language }) + search + hash);
}
