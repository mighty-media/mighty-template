/** Web server entry: renders pages and adds the security headers. The native app has no server. */
import { runtimeConfig, securityHeaders } from "@repo/core";
import handler, { createServerEntry } from "@tanstack/react-start/server-entry";

// Built once, because the environment does not change while the server runs.
const headers = Object.entries(securityHeaders(runtimeConfig(process.env)));

export default createServerEntry({
  async fetch(request) {
    const response = await handler.fetch(request);
    const merged = new Headers(response.headers);
    for (const [name, value] of headers) merged.set(name, value);
    // A new response, because redirects have headers that cannot be changed.
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: merged,
    });
  },
});
