import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import mdx from "fumadocs-mdx/vite";
import { defineConfig } from "vite";

/** The revision being built, as Appwrite Sites or the container build name it. */
const commit = process.env.APPWRITE_VCS_COMMIT_HASH || process.env.COMMIT_SHA || "";

export default defineConfig({
  define: { "import.meta.env.COMMIT": JSON.stringify(commit) },
  server: { port: 3001 },
  worker: { format: "es" },
  // Fonts stay files: inlined, every page would download all alphabets inside its CSS, and the
  // security policy would have to allow data URLs for fonts.
  build: { assetsInlineLimit: (file) => (file.endsWith(".woff2") ? false : undefined) },
  resolve: { tsconfigPaths: true },
  plugins: [
    mdx(),
    tailwindcss(),
    // Every page is written to HTML at build time, so any static host can serve the website.
    tanstackStart({
      prerender: { enabled: true, crawlLinks: true, failOnError: true },
      pages: [{ path: "/" }, { path: "/docs" }, { path: "/api/search" }],
    }),
    react(),
  ],
});
