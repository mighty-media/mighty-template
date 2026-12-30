/**
 * Which language a person gets, the same rule everywhere: what they chose, else the first language
 * of their browser or device that we have, else the base language. Pure, so that the server, the
 * apps and the scripts in a page's head share it.
 */

/** Where the chosen language is kept: in local storage and, for the server, in a cookie. */
export const LANGUAGE_KEY = "lang";

export type Direction = "ltr" | "rtl";

/**
 * Self-contained on purpose: the scripts in a page's head carry its source, so it may only use
 * what every browser has.
 */
export function resolveLanguage(
  chosen: string | null | undefined,
  preferred: readonly string[],
  available: readonly string[],
  fallback: string,
): string {
  if (chosen && available.includes(chosen)) return chosen;
  for (const tag of preferred) {
    let wanted: Intl.Locale;
    try {
      // Also turns old codes into current ones, such as `iw` into `he`.
      wanted = new Intl.Locale(Intl.getCanonicalLocales(tag)[0] as string);
    } catch {
      continue;
    }
    const exact = available.find((code) => code.toLowerCase() === wanted.toString().toLowerCase());
    if (exact) return exact;
    // The same language in the same script first: Chinese of Hong Kong reads Taiwan's better.
    const script = wanted.maximize().script;
    const same = available.filter((code) => new Intl.Locale(code).language === wanted.language);
    const close = same.find((code) => new Intl.Locale(code).maximize().script === script);
    if (close ?? same[0]) return (close ?? same[0]) as string;
  }
  return fallback;
}

/** The languages of an `Accept-Language` header, the most wanted first. */
export function parseAcceptLanguage(header: string | null | undefined): string[] {
  return (header ?? "")
    .split(",")
    .map((part) => {
      const [tag = "", ...parameters] = part.split(";").map((piece) => piece.trim());
      const quality = parameters.find((parameter) => parameter.startsWith("q="));
      return { tag, quality: quality ? Number(quality.slice(2)) || 0 : 1 };
    })
    .filter(({ tag, quality }) => tag !== "" && tag !== "*" && quality > 0)
    .sort((a, b) => b.quality - a.quality)
    .map(({ tag }) => tag);
}

/** The value of a cookie in a `Cookie` header or `document.cookie`. */
export function readCookie(header: string | null | undefined, name: string): string | undefined {
  return (header ?? "")
    .split(";")
    .map((part) => part.trim().split("="))
    .find(([key]) => key === name)?.[1];
}

/**
 * Keeps inserted text, such as an email address, in its own direction inside a sentence of the
 * other direction.
 */
export const isolate = (text: string): string => `\u2068${text}\u2069`;

/**
 * The addresses of a page for search engines: one per language it exists in, and `x-default` for
 * everybody else.
 */
export function alternates<Language extends string>(
  languages: readonly Language[],
  base: Language,
  url: (language: Language) => string,
): { hrefLang: string; href: string }[] {
  return [
    ...languages.map((language) => ({ hrefLang: language as string, href: url(language) })),
    { hrefLang: "x-default", href: url(base) },
  ];
}

/** A language under its own name, such as `Deutsch`. */
export function languageName(code: string): string {
  const name = new Intl.DisplayNames([code], { type: "language" }).of(code) ?? code;
  return name.charAt(0).toLocaleUpperCase(code) + name.slice(1);
}

/** Reads the choice in a page's head; storage can be blocked. */
const READ_CHOICE = `var chosen;try{chosen=localStorage.getItem("${LANGUAGE_KEY}")}catch(e){}if(!chosen){var found=document.cookie.match(/(?:^|; )${LANGUAGE_KEY}=([^;]*)/);chosen=found&&found[1]}`;

/**
 * A value as a literal for the scripts below. JSON alone would let `</script>` in a value end the
 * script element of the page.
 */
const literal = (value: unknown): string =>
  JSON.stringify(value).replace(
    /[<>\u2028\u2029]/g,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );

/** Marks a page that was not made in the visitor's language: its texts wait for the app. */
export const UNLOCALIZED_ATTRIBUTE = "data-unlocalized";

/**
 * For pages that are the same for every language, such as the shell of the installed and the
 * offline app, which have no `lang`: sets it and `dir` before anything is painted. Pages that have
 * a language are left as they are.
 */
export function languageScript(
  directions: Readonly<Record<string, Direction>>,
  fallback: string,
): string {
  return `(function(){var root=document.documentElement;if(root.getAttribute("lang"))return;var resolve=${resolveLanguage};var directions=${literal(directions)};${READ_CHOICE};var language=resolve(chosen,navigator.languages||[],Object.keys(directions),${literal(fallback)});root.lang=language;root.dir=directions[language];root.setAttribute("${UNLOCALIZED_ATTRIBUTE}","")})()`;
}

/**
 * For pages with one address per language: the address decides, and one with a prefix is never
 * redirected. One without is taken to the chosen language. Without a choice only the home page,
 * the neutral entry, follows the browser: search engines advise against redirecting on a guess,
 * and a shared link should open in its own language.
 */
export function redirectScript(languages: readonly string[], base: string): string {
  return `(function(){var resolve=${resolveLanguage};var languages=${literal(languages)};var base=${literal(base)};var path=location.pathname;var first=path.split("/")[1];if(first!==base&&languages.indexOf(first)>=0)return;${READ_CHOICE};if(path!=="/"&&languages.indexOf(chosen)<0)return;var language=resolve(chosen,navigator.languages||[],languages,base);if(language!==base)location.replace("/"+language+path+location.search+location.hash)})()`;
}
