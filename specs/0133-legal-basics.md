---

issue: 133
status: approved
design: pending
---

# Legal basics, self-updating legal texts and reading settings

## Problem

Whoever publishes an app made from this template has duties from the first day, wherever its users
are: an imprint, a complete privacy notice, access to one's own data and the notices
of the libraries shipped with the app. The template covers only part of them. The website has no
imprint or privacy page, the privacy text lacks required points and nobody can take their data
along. The texts are written by hand, so they fall behind the code. People who need larger text,
more contrast or less motion have no setting for it.

The app is meant for the whole world. Where laws set comparable rules, the template follows the
strictest one.

Out of scope: the consent banner for optional parts (#130), header and footer (#87), moderation,
reporting and blocking, verifying anybody's age or a parent's consent, payments and withdrawal,
meeting duties that need a server or a registration inside a country, and any statement that the
texts are legally sufficient.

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
   account's email address, all documents of this user with their history, and the records of criterion 22, and the chosen
   language, theme and reading settings. Nothing else from the device's settings goes in, such
   as the cached sign-in. Signed out, it holds what was written without an account, which is
   what anyone using the app on this device already sees.
5. Signed in and online, the export synchronises first and waits at most 15 seconds. Offline, or
   if that fails or takes longer, it still exports and says that the file holds what is on this
   device. If the signed-in account changes meanwhile, the export stops with a message.
   Cancelling the save dialog does nothing, and a failed save shows an error.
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
13. One data inventory in the repository names every kind of personal data with its purpose, legal
    basis, place, retention and recipients, and every native permission and outside server.
14. The check fails when a migration table or column, a permission, an outside origin or a
    recipient has no entry in the inventory, or an entry has nothing behind it.
15. The privacy notice, the record of processing and the answers for the store privacy forms are
    generated from the inventory at build time. Nobody edits them by hand.
16. Website and app have terms of use with a version and a date. Signed-in users accept them when
    creating an account, and again after a material change. Until they do, sync pauses; the data
    on the device stays usable and exportable.
17. Legal texts name the language that binds. A translation that nobody reviewed says so.
18. Defaults are the strictest comparable rule: ask before storing anything optional, answer data
    requests within 15 days, report a breach at once and within 24 hours at the latest, meet
    WCAG 2.2 AA, send advertising only after explicit consent, never sell data.
19. The docs page lists what only the operator can do per country (representatives,
    registrations, local servers, age limits) and says that the list is not complete. The app is not offered in countries
    that require local servers or a local registration (the owner's decision): the operator
    leaves them out in the store consoles, and the page names them.
20. Data of a special kind, such as religious beliefs (GDPR Article 9), is marked in the
    inventory. Before any of it leaves the device, the person gives explicit consent in a step of
    its own, not bundled with the terms. Withdrawing is as easy: sync stops and the copy on the
    server is deleted, the data on the device stays. Such data never goes to analytics or another
    third party. The bare template has none, a Bible app marks its own.
21. An account needs the confirmation to be at least 18. Younger people use the app without an
    account, and nothing they write leaves the device. No birth date is asked or stored. This is
    a self-declaration, not a check of age.
22. Acceptance of terms, age confirmation and explicit consent, and each withdrawal, are recorded
    on the server with version and time, so that they can be proven.
23. Signing in does not take over what was written on the device without an account by itself. The
    person is asked, and what they decline stays on the device without an account.

## Design

To be drawn in OpenPencil after these criteria: imprint, privacy notice, licence list, the export
button with its states and the reading settings, on desktop and phone, light and dark, one
right-to-left view and one view at 150 %. Built from the design system's components.

## Algorithm

1. `app.config.json` gets `operator` and `providers`, shipped with placeholders.
   `bun run new-app` is extended to reset them to placeholders.
2. The legal pages are built from a list of sections with texts from `messages/`.
3. Export: remember the owner, synchronise if possible (the runtime's `sync` now says whether it
   completed, was skipped or failed), read that owner's versions in pages of 1,000, add account
   and the three settings, check that the owner is still the same, write `{ "format": 1, ... }`
   in parts and hand them to the platform to save.
4. Reading settings: a pure function turns the stored choice into attributes and a root font size
   in percent. A small script in `<head>` applies it before the first paint, styles react to the
   attributes and to the system's own preferences.
5. Inventory: a typed file. The check compares it with the migrations, the native capabilities,
   the content security policy and the server's outside calls. The texts are built from its
   entries and sentences in `messages/`. Cookie and
   browser storage keys are declared in one module that the check reads too. It cannot see data
   put into an existing free-form field, so reviewers check that.
6. Licences: a script reads the production dependencies (npm, and Cargo for native builds), takes
   each package's licence file, or the standard text of its SPDX identifier when it ships none,
   and writes the list and `THIRD-PARTY-NOTICES.txt`, which the website, every native package and
   every container image include. A package with neither fails the build.
7. The configuration names the language that binds and the languages whose legal texts a person
   reviewed. Every other language shows the notice of criterion 17.
8. A local migration adds an index on the owner for the export query.
9. Terms, age and consent: the version of a text is a number that rises with every material
   change, shown with its date. The Rust function records each acceptance and withdrawal in an
   append-only table, added by a migration, and refuses sync without the current ones. The device
   keeps a copy for the export. A repeated record is stored once. Records of a deleted account
   are kept for 3 years, the German limitation period, as in #130. Because installed apps update
   late, the refusal is switched on one release after the screens ship. An older app then keeps
   working on the device and does not sync until it is updated.

| Alternative                        | Why not                                                                                                       |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| An accessibility overlay widget    | a foreign script with its own look; it does not make a page accessible                                        |
| A font for dyslexia                | the font is fixed to IBM Plex Sans Hebrew                                                                     |
| Read aloud                         | screen readers and the system already do it                                                                   |
| A scanner that reads the code      | Bearer writes no legal texts and reads no Rust; Privado's free edition reads only Java and Python             |
| A hosted legal text service        | visitor or operator data at a third party, and it costs money or has conditions                               |
| Export through the Rust function   | needs network and sign-in; the device already holds the data                                                  |
| A licence library for the list     | the repository already reads licences in `scripts/lib/license.ts`                                             |
| Own Tauri command to save the file | no new library, but own code for the dialogs of five systems, including Android's and iOS's protected storage |

## Abstraction

- `packages/core`: operator and provider types, the rule for reading settings and its head script.
- `packages/core` also holds the data inventory and the rule when terms must be accepted again.
- `packages/data`: builds the export and sends acceptance and consent.
- `packages/platform`: `files.save(name, parts)`; a download in the browser, a save dialog in Tauri.
- `packages/ui`: the legal page layout, the reading settings and the licence list.
- `apps/website`: a plain row of links to the legal pages and reading settings on every page,
  replaced by the footer of #87 once it exists.
- `functions/api`: stores the records and refuses sync without them.
- `scripts/`: the notices generator, the inventory check and the text generators.
- New libraries, only used by `packages/platform` and the Tauri shell: `tauri-plugin-dialog` and
  `tauri-plugin-fs` with the packages `@tauri-apps/plugin-dialog` and
  `@tauri-apps/plugin-fs` (official, MIT or Apache 2.0),
  pinned. **Cost of keeping them:** updates together with Tauri. **Way back:** `files.save` is the
  only user.
- Not generalised: no other export formats, no import, no per-country texts.

## Security

- The export is personal data. It is made only on request, stays on the device, is never logged,
  and its file name holds no name or email. Every query is scoped to the current owner.
- The native shell may only open the save dialog and write the chosen file.
- Licence texts and stored settings are untrusted input: texts are shown as plain text, unknown
  values mean the defaults.
- From the configuration, only the operator and provider details that the legal pages need are
  shown.
- Records are written only for the signed-in user, never changed, and checked on the server.
- Generated texts contain only what the inventory states; it holds no secrets.
- Server logs and sign-in records are not on the device. The notice names them, and the operator
  answers requests for them.

## Performance

- Reading settings: under 1 kB inline, no request, nothing per server render.
- Legal pages: static text. The licence list is loaded only when its page is opened.
- Inventory check and text generation run at build and in the checks, never per request. The check of records is one indexed read per sync.
- Export: paged reads and, if possible, one synchronisation, only on request. The file is built
  and written in parts, so that a long history is not held several times in memory. A heavy user
  with 10,000 versions of 2 kB gives about 20 MB.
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
| 13 to 15  | script tests with a made-up undeclared table, permission and origin               |
| 16        | unit and function tests of the version rule; browser test of the new terms        |
| 17        | unit test of the translation notice                                               |
| 18, 19    | tests of the texts; docs review                                                   |
| 20 to 22  | function tests of refusal, record and deletion; browser tests of both steps       |
| 23        | browser test of both answers when signing in with data on the device              |
