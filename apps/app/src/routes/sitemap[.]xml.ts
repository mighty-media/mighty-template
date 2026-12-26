import { createFileRoute } from "@tanstack/react-router";
import { config } from "../lib/config";
import pack from "../content/pack.json";

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: () => {
        const paths = ["/", ...pack.chapters.map((c) => `/read/${c.book}/${c.number}`)];
        const urls = paths.map((p) => `<url><loc>${config.appUrl}${p}</loc></url>`).join("");
        return new Response(
          `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`,
          { headers: { "content-type": "application/xml" } },
        );
      },
    },
  },
});
