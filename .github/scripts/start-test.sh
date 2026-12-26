#!/usr/bin/env bash
# Starts a finished app and checks that it comes up: it creates its database and is still running
# some seconds later. For the packages and systems that WebDriver cannot drive (specs/0012).
#   .github/scripts/start-test.sh <command...>
set -euo pipefail

marker="$(mktemp)"
log="$(mktemp)"
"$@" >"$log" 2>&1 &
app=$!

fail() {
  echo "::error::$1"
  tail -n 100 "$log"
  exit 1
}

database=""
for _ in $(seq 1 90); do
  # Data of an earlier package of this run does not count: it is older than the marker.
  database="$(find "$HOME" -name app.sqlite -newer "$marker" 2>/dev/null | head -n 1 || true)"
  if [[ -n $database ]]; then break; fi
  kill -0 "$app" 2>/dev/null || fail "the app ended before it created its database"
  sleep 1
done
[[ -n $database ]] || fail "the app created no database within 90 seconds"
sleep 10
kill -0 "$app" 2>/dev/null || fail "the app did not stay open"
kill "$app" 2>/dev/null || true
wait "$app" 2>/dev/null || true
echo "✓ the app starts and stays open"
