import { configScript, runtimeConfig } from "@repo/core";
import { createFileRoute } from "@tanstack/react-router";

/**
 * Hands the server's settings to the browser at run time, so that one published container image
 * works with any backend. It is not app logic: the native app has no server and uses the values
 * from build time.
 */
export const Route = createFileRoute("/app-config.js")({
  server: {
    handlers: {
      GET: () =>
        new Response(configScript(runtimeConfig(process.env)), {
          headers: {
            "content-type": "text/javascript; charset=utf-8",
            "cache-control": "no-cache",
          },
        }),
    },
  },
});
