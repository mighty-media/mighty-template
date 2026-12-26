import { createFileRoute } from "@tanstack/react-router";
import { config } from "../lib/config";

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: () => {
        // Public pages only; private ones must not be indexed.
        const paths = ["/"];
        const urls = paths.map((p) => `<url><loc>${config.appUrl}${p}</loc></url>`).join("");
        return new Response(
          `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`,
          { headers: { "content-type": "application/xml" } },
        );
      },
    },
  },
});
