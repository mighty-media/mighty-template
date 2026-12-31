---

issue: 13
status: approved
design: pending
---

# Languages, right to left, and translation through Fink

## Problem

Every text is English and written into the components. A visitor cannot read the website, the docs
or the app in their own language, and a language written right to left, such as Hebrew, would need
layouts to be rebuilt later. Adding a language must become translation work only, without code.

Out of scope: translating the long documentation pages (their routes and fallback are built, the
texts come later), the wording of a product's legal texts (the template's placeholders are
translated like every text), the language of e-mails that Appwrite sends (issue #17), syncing the
chosen language between devices, and the design of the header and profile menu that hold the
language control.

## Behaviour

1. No text of the interface is written into a component; all of it comes from `messages/`. This
   includes errors, empty and loading states, notifications, page titles and descriptions, and
   labels for screen readers. Documentation pages keep their text in their own files.
2. Without a saved choice, the app and the website use the first language of the browser or device
   that we have (`de-AT` matches `de`, `iw` matches `he`). If none matches, English.
3. The language can be changed at any time from the top corner. The choice is kept on the device,
   wins over the browser from then on, and applies without signing in.
4. Every language is offered under its own name (`Deutsch`, `עברית`).
5. In a right-to-left language the whole interface is mirrored: order, alignment, spacing, menus,
   dialogs, search and direction arrows. Logos, icons without a direction and code stay as they are.
6. Text written by people keeps its own direction, so a Hebrew note reads correctly in an English
   interface and the other way round.
7. Public website pages have one address per language: English without prefix (`/docs`), others
   with one (`/de/docs`, `/he/docs`). The address decides the language: one with a prefix is never
   redirected. A visitor without a saved choice is taken to the browser's language from the home
   page without prefix only, and one with a choice from every address without prefix, before the
   page is painted.
8. A documentation page that is not translated shows the English text, marked as English and left
   to right, inside the translated navigation. It is not announced to search engines as a
   translation.
9. The app keeps one address per page for all languages, also offline and in the native shells.
   Before the first paint it has the right `lang` and `dir`.
10. A key missing in a language shows the English text, never the key.
11. A translator changes texts in Fink without programming. The change reaches `dev` through a pull
    request; AI reviewers get the English text of every changed key and comment on meaning and fit.
12. Adding a language means adding its code to the project settings and its message file. No
    component, route or style changes.
13. The template ships English and German. Long text, right to left and writing without spaces
    are proven with three test languages generated from English, until real ones, such as Hebrew
    or Japanese, are translated.
14. A translation may be much longer than English: a short label three times, running text about
    40 %. Layouts wrap and grow. From 320 px width up, and with text at 200 %, nothing is cut off,
    overlaps, scrolls sideways or is squeezed into a column a few letters wide. Only text written
    by people may be shortened with an ellipsis, and the whole of it can still be opened. Form
    fields have a visible label, because a placeholder would be cut off.
15. Every screen and shared component is right in every variant: left to right and right to left,
    short and long text, phone, tablet and desktop, every colour mode, and its empty, loading,
    error and offline states.

## Design

Drawn in `mighty-template · Dev` with the header and profile menu, before anything is built:

- the language control in the top corner, closed and open, desktop and phone,
- every kind of page of the website and the app, and every shared component, five times: English,
  long German, right to left in Hebrew, Japanese without spaces, and on a 320 px phone,
- the empty, loading, error and offline states where a screen has them,
- one page in each colour mode, as modes only switch variables.

The language of a drawn page changes in one place, as a theme does.

Approval: label `design: approved` on issue #13.

## Algorithm

**Choosing a language**, the same everywhere: saved choice, else the first match of
`navigator.languages` on the base language, else `en`. Direction comes from the language
(`getTextDirection`), never from a list in our code.

**Website.** Every language is prerendered, so no page needs a server to choose its language. A
short inline script redirects (`location.replace`, keeping query and hash) from an address without
prefix: to a saved choice from any of them, and, without one, to the browser's language from the
home page only. Google advises against redirecting on a guess, and a shared link should open in
its language. Crawlers see the address they ask for: Google's sends no `Accept-Language` and
renders in English, and the crawlers of AI services run no scripts. Choosing a language saves it
and opens the same page at its new address.
Each page has a canonical address of its own, `hreflang` links to all its translations and to
itself, and `x-default` pointing at the address without prefix. The sitemap lists them. An
untranslated documentation page points its canonical at the English one and gets no `hreflang`.

**App.** The server renders in the language of the cookie, else of the request's `Accept-Language`
(a strategy of our own in Paraglide: its built-in cookie would keep a detected language as if it
had been chosen). The page prerendered for offline use and the native shells is the same for every
language: a short inline script sets `lang` and `dir` from the saved choice or the device before
the first paint, and texts appear once the app has started. Changing the language saves it and
reloads the page, which is simple and leaves no half-translated state.

**Mirroring.** Styles use logical properties only (`ms-`, `pe-`, `start-`, `text-start`), so one
stylesheet serves both directions. Direction arrows are flipped with `rtl:`. `dir` sits on `<html>`
(so portals follow) and is also given to Base UI and Fumadocs for keyboard behaviour. Fields and
blocks with text from people get `dir="auto"`.

**Room for long text.** Layouts are built to grow: flex and grid items may shrink, rows wrap,
text containers have minimum heights instead of fixed ones, and no width is made to fit an English
word. Long words break as a last resort, and running text hyphenates by its language. Tables and
code scroll inside their own box; a table in a search result puts its columns under each other
when they would be a few letters wide. All of this is CSS; nothing measures text in JavaScript.

**Dates, numbers and counts.** `Intl` formats dates and numbers for the chosen language, and a
text that counts something has the plural forms of the message format. No screen shows one yet;
the first one brings its test.

**Fink.** Translators edit `messages/<language>.json` on a branch whose name starts with
`translations`, from `dev`, or in a fork, and open a pull request. The AI review receives the
English source next to each changed text. A build stops on a key that English does not have, on
changed placeholders or markup, on an empty text and on characters that reorder text.

Considered and not chosen:

- **One address for all languages on the website**, as the app has it. No redirect, but search
  engines and AI crawlers would only ever see English, and a server would have to render every
  request instead of serving files.
- **A banner that offers the other language instead of redirecting the home page.** Safest for
  search engines, but the browser language would not be the default.
- **Redirecting every address by the browser's language.** Google advises against redirecting on a
  guess, and a link someone shares would open in another language.
- **A redirect by the server.** Static hosting has none, and crawlers could be locked out of a
  version. Search engines render with English, so the script leaves English addresses to them.
- **Runtime translation libraries (i18next and others).** They ship every text and a lookup to the
  browser. Paraglide compiles to functions, so a page carries only what it uses, and Fink edits
  its files.

**Cost and way back.** Paraglide and its plugin are free (MIT), work only during the build and need
no service or account. Upkeep is keeping two pinned packages current, which Dependabot proposes.
The way back: the texts are plain JSON files with keys, and the language rules in `packages/core`
do not use Paraglide. Another library would take over the compile step and replace the calls of
the generated code in the two apps; nothing stored on a device or a server depends on it.

## Abstraction

- `messages/<language>.json` and `project.inlang/` at the root: the one source of languages and
  texts. Fink reads the settings there; a build compiles a copy that loads the same version of the
  message format from the installed, locked package.
- Paraglide JS and its message format plugin (pinned, at least 14 days old, MIT) compile them in
  each app's build. Generated code is not committed. No new package of our own.
- `packages/core`: pure functions for "which language", the alternate addresses and the two
  inline scripts, with tests. Both apps use them.
- `packages/ui`: a `LanguagePicker` that takes the languages, the current one and a callback, so
  the header decides where it sits. Shared components get their texts from the caller.
- `apps/website`: Fumadocs' own `i18n` for the docs and its interface texts, a search index per
  language, a sitemap and `robots.txt`.
- The shared components (issue #102) wrap, and their tests refuse classes bound to one side or
  cutting text off. This spec extends the checks to every page and language.
- Three test languages exist only in development and test builds (`bun run build:test`): `en-XA`,
  much longer and accented, `he-XB`, right to left in Hebrew letters, and `ja-XA`, wide letters
  without spaces. They change every translated text, so hard-coded text, overflow, bad line breaks
  and broken mirroring show up without any real translation.

Not built: our own translation files format, a translation server, or per-user server settings.

## Security

- Translations are untrusted input from outside contributors. They are rendered as plain text,
  never as HTML. The build fails when placeholders differ from the English ones, or when a text
  holds bidirectional embeddings or overrides, which could disguise what it says. A link in a text
  is a placeholder filled by code, so a translation cannot point it elsewhere. A person or auto
  merge only takes changes under `messages/` from translation branches.
- The saved choice and the browser list are matched against the fixed list of languages before
  they are used in an address or attribute, so no crafted value redirects anywhere.
- The inline scripts are constant code of ours; no security policy changes. The policies of the
  website and the web app allow inline scripts, and Tauri adds the hash of each script of the
  bundled page to the native policy at build time.
- The project loads the message format plugin from the locked npm package, so no tool runs code
  from the network. Fink runs no code that the project names: it brings its own copy of the plugin.
- No personal data: the choice stays in the browser.

## Performance

- A page's bundle holds only the texts it uses, in every language; with many languages, builds
  per language come later. No request is made to find the language.
- Fonts are split by alphabet; Hebrew files load only for Hebrew text and are preloaded only on
  Hebrew pages. Arabic, Japanese and other scripts that IBM Plex Sans Hebrew does not cover use
  the system font.
- Build time and the number of static files grow with each language (pages × languages).
- The redirect costs one extra request on a first visit in another language, and nothing after.
- One right-to-left stylesheet is avoided by logical properties.
- Room for long text costs no script, and test languages are not part of released builds.

## Verification

| Criterion | Test                                                                                    |
| --------- | --------------------------------------------------------------------------------------- |
| 1, 10     | unit: keys, placeholders, empty and reordering texts; browser: all text is marked       |
| 2, 3      | unit (`core`): matching; browser: with another browser language, then after a choice    |
| 4         | unit: picker names                                                                      |
| 5, 6      | unit: no one-sided classes; browser: right-to-left test language                        |
| 7, 8      | browser: prerendered HTML has `lang`, `dir`, canonical, `hreflang`; redirect rules      |
| 9         | browser: offline start keeps language and direction; the native app loads that shell    |
| 11        | unit (`scripts`): the review input contains the English texts                           |
| 12        | unit: a language added to the settings is in the build; picker and routes read its list |
| 13        | unit: German and English are complete; test languages only in development and tests     |
| 14        | browser: every page in every language, 320 to 1280 px and 200 % text: nothing cut off   |
| 15        | browser: the same right to left, account and error states; review of the drawings       |
