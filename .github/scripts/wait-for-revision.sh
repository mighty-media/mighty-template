#!/usr/bin/env bash
# Waits until a deployed page shows the expected revision, so that tests run against the new
# version and not the old one.
#   .github/scripts/wait-for-revision.sh <url> <commit>
set -euo pipefail

url="$1"
revision="$2"
for _ in $(seq 1 120); do
  if curl --proto '=https' --tlsv1.2 -fsSL --max-time 20 "$url" | grep -qF "$revision"; then
    exit 0
  fi
  sleep 10
done
echo "::error::$url did not show revision $revision within 20 minutes"
exit 1
