import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";

/** Set by the Tauri CLI. The native app has no server, so it gets a purely static build. */
const native = !!process.env.TAURI_ENV_PLATFORM;

export default defineConfig({
  envDir: "../..",
  define: { "import.meta.env.NATIVE": JSON.stringify(native) },
  server: { port: 3000, strictPort: true },
  worker: { format: "es" },
  // Fonts stay files: inlined, every page would download all alphabets inside its CSS, and the
  // security policy would have to allow data URLs for fonts.
  build: { assetsInlineLimit: (file) => (file.endsWith(".woff2") ? false : undefined) },
  optimizeDeps: { exclude: ["@sqlite.org/sqlite-wasm"], include: ["json-bigint"] },
  plugins: [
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
});
