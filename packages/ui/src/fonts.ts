import hebrewRegular from "@fontsource/ibm-plex-sans-hebrew/files/ibm-plex-sans-hebrew-hebrew-400-normal.woff2?url";
import hebrewSemibold from "@fontsource/ibm-plex-sans-hebrew/files/ibm-plex-sans-hebrew-hebrew-600-normal.woff2?url";
import regular from "@fontsource/ibm-plex-sans-hebrew/files/ibm-plex-sans-hebrew-latin-400-normal.woff2?url";
import semibold from "@fontsource/ibm-plex-sans-hebrew/files/ibm-plex-sans-hebrew-latin-600-normal.woff2?url";

const preload = (href: string) => ({
  rel: "preload",
  href,
  as: "font" as const,
  type: "font/woff2",
  crossOrigin: "anonymous" as const,
});

/**
 * Head links that fetch the fonts of a page before the first paint, so that text does not move
 * when they arrive: the Latin files everywhere, the Hebrew ones too where the language uses Hebrew
 * letters. Other alphabets load when a page needs them.
 */
export function fontPreloadsFor(language: string) {
  const hebrew = new Intl.Locale(language).maximize().script === "Hebr";
  return [regular, semibold, ...(hebrew ? [hebrewRegular, hebrewSemibold] : [])].map(preload);
}
