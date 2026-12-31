---
issue: 133
status: approved
design: pending
---

# Legal basics and reading settings

## Problem

Whoever publishes an app made from this template has duties from the first day, in Germany and the
EU among others: an imprint, a complete privacy notice, access to one's own data and the notices
of the libraries shipped with the app. The template covers only part of them. The website has no
imprint or privacy page, the privacy text lacks required points and nobody can take their data
along. People who need larger text, more contrast or less motion have no setting for it.

Out of scope: consent (#130), header and footer (#87), terms of use, moderation, reporting and
blocking, age checks and consent to religious data (they come with community features), payments
and withdrawal, and any statement that the texts are legally sufficient.

## Behaviour

1. The operator (name, postal address, email) and the service providers that receive data are
   written down in one place. Imprint and privacy notice of website and app take them from there.
   Until they are filled in, the pages show visible placeholders.
2. Website and app have an imprint and a privacy notice, linked from every page, readable without
   sign-in and, once loaded, without network in the installed app.
3. The privacy notice names the controller, the data on the device and on the server, server logs,
   each purpose with its legal basis, the recipients, how long data is kept, the rights of the
   person and the right to complain to a supervisory authority. It says to have it reviewed.
4. The settings of the app offer "Export my data". It saves one readable JSON file with the
   account (email, name), all documents of this user with their history and the settings kept on
   the device. Signed out, it holds what was written without an account.
5. Signed in and online, the export synchronises first. Offline, or if that fails, it still
   exports and says that the file holds what is on this device. Cancelling the save dialog does
   nothing, and a failed save shows an error.
6. The export holds no data of another user of the same device.
7. Reading settings offer text size (100, 115, 130 and 150 %), more contrast and less motion, and
   a way back to the defaults. The app has them in its settings, the website behind a footer link.
8. Without a choice, contrast and motion follow the system, and text size follows the browser.
   A choice applies before the first paint, survives a restart and works offline. Blocked or
   unreadable storage gives the defaults.
9. At 150 % nothing is cut off and nothing scrolls sideways, also on a phone and right to left.
10. Website and app list every shipped library with version and licence text, and every build and
    container image carries the same list as a file (#106). The list is generated at build time.
11. A docs page lists what stays paperwork: processing agreements, record of processing, data
    breach notice within 72 hours, review of the texts, store privacy forms, donation links in
    store builds and what to clear before community features.
12. All new texts come in every language of the app and work with keyboard and screen reader.

## Design

To be drawn in OpenPencil after these criteria: imprint, privacy notice, licence list, the export
button with its states and the reading settings, on desktop and phone, light and dark, one
right-to-left view and one view at 150 %. Built from the design system's components.

## Algorithm

1. `app.config.json` gets `operator` and `providers`. `bun run new-app` writes placeholders.
2. The legal pages are built from a list of sections with texts from `messages/`.
3. Export: synchronise if possible, read all versions of the current owner in one query, add
   account and settings, write `{ "format": 1, ... }`, hand it to the platform to save.
4. Reading settings: a pure function turns the stored choice into attributes and a root font size
   in percent. A small script in `<head>` applies it before the first paint, styles react to the
   attributes and to the system's own preferences.
5. Licences: a script reads the production dependencies (npm, and Cargo for native builds), takes
   each package's licence file, or the standard text of its SPDX identifier when it ships none,
   and writes the list and `THIRD-PARTY-NOTICES.txt`. A package with neither fails the build.

| Alternative                        | Why not                                                                                                       |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| An accessibility overlay widget    | a foreign script with its own look; it does not make a page accessible                                        |
| A font for dyslexia                | the font is fixed to IBM Plex Sans Hebrew                                                                     |
| Read aloud                         | screen readers and the system already do it                                                                   |
| A hosted legal text service        | visitor or operator data at a third party, and it costs money or has conditions                               |
| Export through the Rust function   | needs network and sign-in; the device already holds the data                                                  |
| A licence library for the list     | the repository already reads licences in `scripts/lib/license.ts`                                             |
| Own Tauri command to save the file | no new library, but own code for the dialogs of five systems, including Android's and iOS's protected storage |

## Abstraction

- `packages/core`: operator and provider types, the rule for reading settings and its head script.
- `packages/data`: builds the export.
- `packages/platform`: `files.save(name, text)`; a download in the browser, a save dialog in Tauri.
- `packages/ui`: the legal page layout, the reading settings and the licence list.
- `scripts/`: the notices generator.
- New libraries, only used by `packages/platform` and the Tauri shell: `tauri-plugin-dialog` and
  `tauri-plugin-fs` with their `@tauri-apps/plugin-*` packages (official, MIT or Apache 2.0),
  pinned. **Cost of keeping them:** updates together with Tauri. **Way back:** `files.save` is the
  only user.
- Not generalised: no other export formats, no import, no per-country texts.

## Security

- The export is personal data. It is made only on request, stays on the device, is never logged,
  and its file name holds no name or email. Every query is scoped to the current owner.
- The native shell may only open the save dialog and write the chosen file.
- Licence texts and stored settings are untrusted input: texts are shown as plain text, unknown
  values mean the defaults.
- The operator's address is public by law. Nothing else from the configuration is shown.
- Server logs and sign-in records are not on the device. The notice names them, and the operator
  answers requests for them.

## Performance

- Reading settings: under 1 kB inline, no request, nothing per server render.
- Legal pages: static text. The licence list is loaded only when its page is opened.
- Export: one query and, if possible, one synchronisation, only on request. A heavy user with
  10,000 versions of 2 kB gives about 20 MB in memory once.
- Licences are collected at build time, never while running.

## Verification

| Criterion | Test                                                                              |
| --------- | --------------------------------------------------------------------------------- |
| 1, 3      | unit test of the sections; browser tests of both sites with a filled config       |
| 2         | browser tests: links on every page, signed out, offline                           |
| 4, 6      | unit tests of the export with two owners; browser test of the download            |
| 5         | browser tests offline and with a failing server; platform test for cancel         |
| 7, 8      | unit tests of the rule; browser tests with system preferences and blocked storage |
| 9         | browser tests at 150 %, phone width, both directions                              |
| 10        | script tests with made-up packages; build test that the file is present           |
| 11        | docs build and review                                                             |
| 12        | accessibility check, keyboard test and the language tests                         |
