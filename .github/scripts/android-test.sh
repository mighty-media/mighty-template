#!/usr/bin/env bash
# Installs the debug APK on the running emulator and drives it with Maestro. A script of its own,
# because the emulator action runs every line of its "script" input separately.
set -euo pipefail

# APK names a finished download to test; without it, the debug build of the live tests is taken.
apk="${APK:-$(find apps/app/src-tauri/gen/android/app/build/outputs/apk -name '*.apk' | head -n 1)}"
app_id="$(jq -r .identifier apps/app/src-tauri/tauri.conf.json)"
results=apps/app/test-results
mkdir -p "$results"

drive() { # attempt
  {
    timeout 120 adb wait-for-device &&
      adb install -r "$apk" &&
      maestro test --debug-output "$results/attempt-$1" --flatten-debug-output \
        -e APP_ID="$app_id" apps/app/live/mobile
  } 2>&1 | tee "$results/attempt-$1.log"
}

# On shared runners adb can lose a running emulator for a moment. That ends the Maestro session
# whatever the app does, so the attempt says nothing about the app.
lost_device() { # attempt
  grep -qE "DeviceServerDiedException|device offline|device 'emulator-[0-9]+' not found" \
    "$results/attempt-$1.log"
}

# Into the job log, which can be read without downloading anything.
diagnose() {
  adb devices || true
  if timeout 60 adb logcat -d >"$results/logcat.txt"; then
    grep -E 'FATAL|AndroidRuntime|chromium|Tauri|lowmemorykiller|Watchdog|adbd' \
      "$results/logcat.txt" | tail -n 80 || true
  fi
  find "$results" -name 'commands-*.json' -exec tail -c 3000 {} + || true
  find "$results" -name 'maestro.log' -exec tail -n 60 {} + || true
}

if drive 1; then exit 0; fi
# Only a lost device is tried again, and only once. A failed check fails the job at once.
if lost_device 1; then
  echo "::warning::adb lost the emulator during the Android test, running it once more"
  if drive 2; then exit 0; fi
fi
diagnose
exit 1
