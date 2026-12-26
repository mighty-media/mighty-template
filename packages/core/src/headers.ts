/** HTTP security headers of the web app. Pure, so that the server and tests share it. */
import type { RuntimeConfig } from "./config.ts";

const SELF = "'self'";

/** The origins of the configured addresses; anything unreadable is left out, and thereby blocked. */
const origins = (...addresses: readonly (string | undefined)[]) =>
  addresses.flatMap((address) =>
    address && URL.canParse(address) ? [new URL(address).origin] : [],
  );

const sources = (...extra: readonly string[]) => [...new Set([SELF, ...extra])].join(" ");

/**
 * Everything from other origins is blocked, except the configured backend and analytics.
 * Inline scripts stay allowed: server rendered state and the offline shell need them, and a new
 * nonce per response would rule out caching the shell. React escapes what it renders, so this is
 * the second line of defence, not the first.
 */
export function securityHeaders(
  config: Pick<RuntimeConfig, "appwriteEndpoint" | "analyticsUrl">,
): Record<string, string> {
  const analytics = origins(config.analyticsUrl);
  const policy = {
    "default-src": SELF,
    // The browser database is SQLite compiled to WebAssembly.
    "script-src": sources("'unsafe-inline'", "'wasm-unsafe-eval'", ...analytics),
    "style-src": sources("'unsafe-inline'"),
    "img-src": sources("data:", "blob:"),
    "connect-src": sources(...origins(config.appwriteEndpoint), ...analytics),
    "object-src": "'none'",
    "base-uri": SELF,
    "form-action": SELF,
    "frame-ancestors": "'none'",
  };
  return {
    "content-security-policy": Object.entries(policy)
      .map(([directive, value]) => `${directive} ${value}`)
      .join("; "),
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "strict-origin-when-cross-origin",
    "permissions-policy": "camera=(), microphone=(), geolocation=()",
    // Browsers ignore it over plain HTTP, so local testing is not affected.
    "strict-transport-security": "max-age=31536000",
  };
}
