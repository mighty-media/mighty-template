import { fileURLToPath } from "node:url";
import { paraglideVitePlugin } from "@inlang/paraglide-js";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";
import { prepareProject, testLanguages } from "../../scripts/lib/i18n.ts";

/** Set by the Tauri CLI. The native app has no server, so it gets a purely static build. */
const native = !!process.env.TAURI_ENV_PLATFORM;

export default defineConfig(({ command, isPreview }) => ({
  envDir: "../..",
  define: { "import.meta.env.NATIVE": JSON.stringify(native) },
  server: { port: 3000, strictPort: true },
  worker: { format: "es" },
  // Fonts stay files: inlined, every page would download all alphabets inside its CSS, and the
  // security policy would have to allow data URLs for fonts.
  build: { assetsInlineLimit: (file) => (file.endsWith(".woff2") ? false : undefined) },
  optimizeDeps: { exclude: ["@sqlite.org/sqlite-wasm"], include: ["json-bigint"] },
  plugins: [
    paraglideVitePlugin({
      project: prepareProject({
        root: fileURLToPath(new URL("../..", import.meta.url)),
        app: fileURLToPath(new URL(".", import.meta.url)),
        testLanguages: testLanguages(command === "serve" && !isPreview),
      }).path,
      outdir: "./src/paraglide",
      // Its own strategy instead of the built-in cookie: that one saves a detected language as
      // if it were chosen, and the browser's language could never change again.
      strategy: ["custom-choice", "baseLocale"],
    }),
    tailwindcss(),
    tanstackStart({
      // The web build renders pages on the server and also emits `_shell.html`, which the service
      // worker serves offline. The native build uses that shell as its `index.html`.
      spa: { enabled: true, prerender: { outputPath: native ? "/index" : "/_shell" } },
    }),
    react(),
    // Compressed once at build time, so that serving assets costs no CPU.
    ...(native ? [] : [nitro({ compressPublicAssets: true })]),
  ],
}));
