import regular from "@fontsource/ibm-plex-sans-hebrew/files/ibm-plex-sans-hebrew-latin-400-normal.woff2?url";
import semibold from "@fontsource/ibm-plex-sans-hebrew/files/ibm-plex-sans-hebrew-latin-600-normal.woff2?url";

/**
 * Head links that fetch the two fonts of every page before the first paint, so that text does not
 * move when they arrive. Only the Latin files: other scripts load when a page needs them.
 */
export const fontPreloads = [regular, semibold].map((href) => ({
  rel: "preload",
  href,
  as: "font" as const,
  type: "font/woff2",
  crossOrigin: "anonymous" as const,
}));
