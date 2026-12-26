---

issue: 12
status: approved
design: none
---

# Every release carries every app

## Problem

A release has notes and container images but no app to download. Out of scope: uploads to stores,
paid signing certificates, iOS files (Apple only allows signed apps) and automatic updates.

## Behaviour

1. A release of a new version carries: Linux `deb`, `rpm`, `AppImage`, Flatpak and Snap for x64
   and arm64; Windows `exe` and `msi` for x64, arm64 and x86; one macOS `dmg` for Intel and Apple
   chips; Android `apk` and `aab` for all processors; and `SHA256SUMS`.
2. File names say app, version, system and processor.
3. Without an Android key the release has no Android files and the run says why.
4. The release is a draft until every file is built and has passed its test, and until the images
   for x86 and ARM have started. One failure keeps it a draft; re-running the failed jobs resumes.
5. The image tags `x.y.z` and `latest` only ever name tested images.
6. Each file is tested on its system: deb, AppImage, exe and msi are installed, clicked through
   and restarted; APK the same on an x86-64 emulator; rpm, Flatpak, Snap and dmg are installed and
   started. Not tested: the `aab`, and Android on ARM.
7. A change to the builds is tried in its pull request, and the builds can be started by hand.

## Design

`design: none`: no screen changes.

## Algorithm

`release.yml` drafts the release, builds images under a `-candidate` tag, calls `apps.yml`, and
only publishes when everything passed. Each system builds on its own runner
(Linux natively on x64 and arm64, because an AppImage cannot be cross built, on the oldest
supported Ubuntu). Flatpak and Snap repackage the finished `deb` instead of compiling again. A
job attaches all files to the draft and the last one publishes it.

New in CI only: `flatpak-builder` (from Ubuntu) and `snapcraft` (channel 8.x), the official tools
for the two formats Tauri does not build. Keeping them means raising the GNOME runtime version now
and then; the way back is to remove the job `linux-sandboxed`. Considered: `tauri-apps/tauri-action`
(one more dependency that needs write access during the build); 32-bit ARM Linux (only by
emulation, about an hour per release).

## Abstraction

Naming and the two package descriptions are pure functions in `scripts/lib/packaging.ts`, made
from `tauri.conf.json` and `app.config.json`, so a new app needs no edit.

## Security

Builds run with read access and no secrets. The Android key is only in the environment
`production`, used in a job that runs no code of the repository. Only the upload job may write.
Flatpak and Snap are sandboxed with network and notification access only. Desktop files are not
signed by a certificate; `SHA256SUMS` lets people check a download.

## Performance

Runs only for a release (about twenty runners, free for public repositories) and costs nothing
while the app is running.

## Verification

1, 2, 6: the run of `apps.yml` in the pull request; `scripts/test/packaging.test.ts`. 3 to 5:
`scripts/test/release.test.ts` and the conditions in `release.yml`, seen with the first release.
7: this pull request.
