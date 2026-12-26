#!/usr/bin/env bash
# Installs the debug APK on the running emulator and drives it with Maestro. A script of its own,
# because the emulator action runs every line of its "script" input separately.
set -euo pipefail

apk="$(find apps/app/src-tauri/gen/android/app/build/outputs/apk -name '*.apk' | head -n 1)"
adb install -r "$apk"
maestro test -e APP_ID="$(jq -r .identifier apps/app/src-tauri/tauri.conf.json)" apps/app/live/mobile
