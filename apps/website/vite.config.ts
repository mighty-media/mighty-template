import { fileURLToPath } from "node:url";
import { paraglideVitePlugin } from "@inlang/paraglide-js";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import mdx from "fumadocs-mdx/vite";
import { defineConfig } from "vite";
import { prepareProject, testLanguages } from "../../scripts/lib/i18n.ts";

/** The revision being built, as Appwrite Sites or the container build name it. */
const commit = process.env.APPWRITE_VCS_COMMIT_HASH || process.env.COMMIT_SHA || "";

export default defineConfig(({ command, isPreview }) => {
  const project = prepareProject({
    root: fileURLToPath(new URL("../..", import.meta.url)),
    app: fileURLToPath(new URL(".", import.meta.url)),
    testLanguages: testLanguages(command === "serve" && !isPreview),
  });
  // Every language has its own addresses, with a prefix except for the base language. The pages
  // they link to are found by crawling.
  const localized = project.locales.flatMap((locale) => {
    const prefix = locale === project.baseLocale ? "" : `/${locale}`;
    return [`${prefix}/`, `${prefix}/docs`, `/api/search/${locale}`];
  });
  return {
    define: { "import.meta.env.COMMIT": JSON.stringify(commit) },
    server: { port: 3001 },
    worker: { format: "es" },
    // Fonts stay files: inlined, every page would download all alphabets inside its CSS, and the
    // security policy would have to allow data URLs for fonts.
    build: { assetsInlineLimit: (file) => (file.endsWith(".woff2") ? false : undefined) },
    resolve: { tsconfigPaths: true },
    plugins: [
      paraglideVitePlugin({
        project: project.path,
        outdir: "./src/paraglide",
        // The address says the language, so that every language can be found and shared.
        strategy: ["url", "baseLocale"],
      }),
      mdx(),
      tailwindcss(),
      // Every page is written to HTML at build time, so any static host can serve the website.
      tanstackStart({
        prerender: { enabled: true, crawlLinks: true, failOnError: true },
        pages: [...localized, "/sitemap.xml", "/robots.txt"].map((path) => ({ path })),
      }),
      react(),
    ],
  };
});
