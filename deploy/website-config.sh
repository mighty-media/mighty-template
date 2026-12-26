#!/bin/sh
# Writes the deployment's public settings into /tmp, so that the image can run read-only.
set -eu

# Quotes, backslashes, semicolons and line breaks would break out of the JavaScript string or the
# nginx directive below.
clean() { printf '%s' "$1" | tr -d '"'"'"'\\\n\r<>;{} '; }

analytics="$(clean "${ANALYTICS_URL:-}")"

printf 'window.__APP_CONFIG__={"analyticsUrl":"%s","analyticsSiteId":"%s"};\n' \
  "$analytics" "$(clean "${ANALYTICS_SITE_ID:-}")" > /tmp/app-config.js

# The same policy as packages/core/src/headers.ts, without a backend: the website has none.
cat > /tmp/security-headers.conf <<CONF
add_header Content-Security-Policy "default-src 'self'; script-src 'self' 'unsafe-inline' $analytics; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' $analytics; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'" always;
add_header X-Content-Type-Options nosniff always;
add_header X-Frame-Options DENY always;
add_header Referrer-Policy strict-origin-when-cross-origin always;
add_header Permissions-Policy "camera=(), microphone=(), geolocation=()" always;
add_header Strict-Transport-Security "max-age=31536000" always;
CONF
