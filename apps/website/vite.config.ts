import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import mdx from "fumadocs-mdx/vite";
import { defineConfig } from "vite";

export default defineConfig({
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
