---

issue: 13
status: draft
design: pending
---

# Languages, right to left, and translation through Fink

## Problem

Every text is English and written into the components. A visitor cannot read the website, the docs
or the app in their own language, and a language written right to left, such as Hebrew, would need
layouts to be rebuilt later. Adding a language must become translation work only, without code.

Out of scope: translating the long documentation pages (their routes and fallback are built, the
texts come later), legal texts (every product writes its own), the language of e-mails that
Appwrite sends (issue #17), syncing the chosen language between devices, and the design of the
header and profile menu that hold the language control.

## Behaviour

1. No text that a user sees is written into a component; all come from `messages/`. This includes
   errors, empty and loading states, notifications, page titles and descriptions, and labels for
   screen readers.
2. Without a saved choice, the app and the website use the first language of the browser or device
   that we have (`de-AT` matches `de`, `iw` matches `he`). If none matches, English.
3. The language can be changed at any time from the top corner. The choice is kept on the device,
   wins over the browser from then on, and applies without signing in.
4. Every language is offered under its own name (`Deutsch`, `עברית`).
5. In a right-to-left language the whole interface is mirrored: order, alignment, spacing, menus,
   dialogs, search and direction arrows. Logos, icons without a direction and code stay as they are.
6. Text written by people keeps its own direction, so a Hebrew note reads correctly in an English
   interface and the other way round.
7. Dates, numbers and plurals follow the chosen language.
8. Public website pages have one address per language: English without prefix (`/docs`), others
   with one (`/de/docs`, `/he/docs`). A visitor without a saved choice who opens an address without
   prefix is taken to their language before the page is painted. An address with a prefix is never
   redirected.
9. A documentation page that is not translated shows the English text, left to right, inside the
   translated navigation. It is not announced to search engines as a translation.
10. The app keeps one address per page for all languages, also offline and in the native shells.
    Before the first paint it has the right `lang` and `dir`.
11. A key missing in a language shows the English text, never the key.
12. A translator changes texts in Fink without programming. The change reaches `dev` through a pull
    request; AI reviewers get the English text of every changed key and comment on meaning and fit.
13. Adding a language means adding its code to the project settings and its message file. No
    component, route or style changes.
14. The template ships English and German. Long text and right to left are proven with two test
    languages generated from English, until real ones, such as Hebrew, are translated.
15. A translation may be much longer than English: a short label three times, running text about
    40 %. Layouts wrap and grow. From 320 px width up, and with text at 200 %, nothing is cut off,
    overlaps or scrolls sideways. Only text written by people may be shortened with an ellipsis,
    and the whole of it can still be opened.
16. Every screen and shared component is right in every variant: left to right and right to left,
    short and long text, phone, tablet and desktop, every colour mode, and its empty, loading,
    error and offline states.

## Design

Drawn in `mighty-template · Dev` with the header and profile menu, before anything is built:

- the language control in the top corner, closed and open, desktop and phone,
- every kind of page of the website and the app, and every shared component, four times: English,
  long German, right to left in Hebrew, and on a 320 px phone,
- the empty, loading, error and offline states where a screen has them,
- one page in each colour mode, as modes only switch variables.

Approval: label `design: approved` on issue #13.

## Algorithm

**Choosing a language**, the same everywhere: saved choice, else the first match of
`navigator.languages` on the base language, else `en`. Direction comes from the language
(`getTextDirection`), never from a list in our code.

**Website.** Every language is prerendered. A short inline script on addresses without prefix
redirects (`location.replace`, keeping query and hash) when the chosen language is not English and
the page exists in it. Choosing a language saves it and opens the same page at its new address.
Each page has a canonical address of its own, `hreflang` links to all its translations and to
itself, and `x-default` pointing at the address without prefix. The sitemap lists them. An
untranslated documentation page points its canonical at the English one and gets no `hreflang`.

**App.** The inline script that already sets the theme also sets `lang` and `dir` from the same
choice. The page prerendered for offline use is the same for every language. Changing the language
saves it and reloads the page, which is simple and leaves no half-translated state.

**Mirroring.** Styles use logical properties only (`ms-`, `pe-`, `start-`, `text-start`), so one
stylesheet serves both directions. Direction arrows are flipped with `rtl:`. `dir` sits on `<html>`
(so portals follow) and is also given to Base UI and Fumadocs for keyboard behaviour. Fields and
blocks with text from people get `dir="auto"`.

**Room for long text.** Layouts are built to grow: flex and grid items may shrink, rows wrap,
text containers have minimum heights instead of fixed ones, and no width is made to fit an English
word. Long words break as a last resort, and running text hyphenates by its language. Tables and
code scroll inside their own box. All of this is CSS; nothing measures text in JavaScript.

**Fink.** Translators edit `messages/<language>.json` on a branch whose name starts with
`translations`, from `dev`, and open a pull request. The AI review receives the English source
next to each changed text.

Considered and not chosen:

- **One address for all languages on the website.** No redirect, but search engines would only ever
  see English.
- **A banner that offers the other language instead of redirecting.** Safest for search engines,
  but the browser language would not be the default.
- **A redirect by the server.** Static hosting has none, and crawlers could be locked out of a
  version. Search engines render with English, so the script leaves English addresses to them.
- **Runtime translation libraries (i18next and others).** They ship every text and a lookup to the
  browser. Paraglide compiles to functions, so a page carries only what it uses, and Fink edits
  its files.

## Abstraction

- `messages/<language>.json` and `project.inlang/` at the root: the one source of languages and
  texts.
- Paraglide JS (pinned, at least 14 days old, MIT) compiles them in each app's build. Generated
  code is not committed. No new package of our own.
- `packages/core`: two pure functions, "which language" and "which alternate addresses", with
  tests. They are reused by both apps.
- `packages/ui`: a `LanguagePicker` that takes the languages, the current one and a callback, so
  the header decides where it sits. Shared components get their texts from the caller.
- `apps/website`: Fumadocs' own `i18n` for routes, its interface texts and search.
- The shared components (issue #102) wrap, and their tests refuse classes bound to one side and
  stretch texts threefold right to left. This spec extends both to every page and language.
- Two test languages exist only in development and test builds: `en-XA`, much longer and accented,
  and `ar-XB`, right to left. Both mark every translated text, so hard-coded text, overflow and
  broken mirroring show up without any real translation.

Not built: our own translation files format, a translation server, or per-user server settings.

## Security

- Translations are untrusted input from outside contributors. They are rendered as plain text,
  never as HTML, and placeholders must match the English ones or the build fails. A link in a text
  is a placeholder filled by code, so a translation cannot point it elsewhere. A person or auto
  merge only takes changes under `messages/` from translation branches.
- The saved choice and the browser list are matched against the fixed list of languages before
  they are used in an address or attribute, so no crafted value redirects anywhere.
- The inline script is constant code of ours; the security policy does not change.
- The inlang settings turn telemetry off and pin the message format plugin to an exact version.
- No personal data: the choice stays in the browser.

## Performance

- Only the texts a page uses are in its bundle. No request is made to find the language.
- Fonts are split by alphabet; Hebrew files load only for Hebrew text and are preloaded only on
  Hebrew pages. Arabic is not part of IBM Plex Sans Hebrew and would use the system font.
- Build time and the number of static files grow with each language (pages × languages).
- The redirect costs one extra request on a first visit in another language, and nothing after.
- One right-to-left stylesheet is avoided by logical properties.
- Room for long text costs no script, and test languages are not part of released builds.

## Verification

| Criterion | Test                                                                                 |
| --------- | ------------------------------------------------------------------------------------ |
| 1, 11     | unit: only known keys, no literal text in components; browser: all text is marked    |
| 2, 3      | unit (`core`): matching; browser: with another browser language, then after a choice |
| 4         | unit: picker names                                                                   |
| 5, 6      | unit: no one-sided classes; browser: right-to-left test language and Hebrew input    |
| 7         | unit: formats and plurals                                                            |
| 8, 9      | browser: prerendered HTML has `lang`, `dir`, canonical, `hreflang`; redirect rules   |
| 10        | browser: offline start keeps language and direction; native: shell attributes        |
| 12        | unit (`scripts`): the review input contains the English texts                        |
| 13        | unit: a language added to the settings appears in picker, routes and sitemap         |
| 14        | unit: the release build offers English and German, no test language                  |
| 15        | browser: every page, long test language, 320 to 1280 px and 200 % text: no overflow  |
| 16        | browser: the same right to left and in every colour mode; review of the drawings     |
