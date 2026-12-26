#!/usr/bin/env bash
# Installs the debug APK on the running emulator and drives it with Maestro. A script of its own,
# because the emulator action runs every line of its "script" input separately.
set -euo pipefail

apk="$(find apps/app/src-tauri/gen/android/app/build/outputs/apk -name '*.apk' | head -n 1)"
results=apps/app/test-results
mkdir -p "$results"
adb install -r "$apk"
if ! maestro test --debug-output "$results" --flatten-debug-output \
  -e APP_ID="$(jq -r .identifier apps/app/src-tauri/tauri.conf.json)" apps/app/live/mobile; then
  adb logcat -d >"$results/logcat.txt"
  exit 1
fi
