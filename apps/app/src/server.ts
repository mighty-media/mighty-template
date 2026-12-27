/**
 * Web server entry: renders pages in the visitor's language and adds the security headers. The
 * native app has no server.
 */
import { runtimeConfig, securityHeaders } from "@repo/core";
import handler, { createServerEntry } from "@tanstack/react-start/server-entry";
import "./lib/language";
import { paraglideMiddleware } from "./paraglide/server";

// Built once, because the environment does not change while the server runs.
const headers = Object.entries(securityHeaders(runtimeConfig(process.env)));

export default createServerEntry({
  async fetch(request) {
    // The middleware's copy of the request is for localized addresses, which the app has none of.
    const response = await paraglideMiddleware(request, () => handler.fetch(request));
    const merged = new Headers(response.headers);
    for (const [name, value] of headers) merged.set(name, value);
    // A page depends on who asks: caches must not hand it to a visitor of another language.
    if (merged.get("content-type")?.startsWith("text/html")) {
      merged.append("vary", "Cookie, Accept-Language");
    }
    // A new response, because redirects have headers that cannot be changed.
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: merged,
    });
  },
});
