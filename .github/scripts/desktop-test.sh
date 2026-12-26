#!/usr/bin/env bash
# Drives the built desktop app through tauri-driver: start, save, restart.
#   .github/scripts/desktop-test.sh <app binary>
set -euo pipefail

binary="$(realpath "$1")"
cd apps/app
tauri-driver &
driver=$!
trap 'kill "$driver"' EXIT
sleep 3
bun live/desktop.ts "$binary"
