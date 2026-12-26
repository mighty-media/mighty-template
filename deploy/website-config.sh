#!/bin/sh
# Writes the deployment's public settings where the pages load them.
set -eu

# Quotes, backslashes and line breaks would break out of the JavaScript string.
clean() { printf '%s' "$1" | tr -d '"\\\n\r<>'; }

printf 'window.__APP_CONFIG__={"analyticsUrl":"%s","analyticsSiteId":"%s"};\n' \
  "$(clean "${ANALYTICS_URL:-}")" "$(clean "${ANALYTICS_SITE_ID:-}")" \
  > /usr/share/nginx/html/app-config.js
