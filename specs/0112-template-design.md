---

issue: 112
status: draft
design: https://cloud.openpencil.dev/documents/1b7120de-3f5d-4933-893d-270eb5696079
---

# One design system for the template app, website and docs

## Problem

The design covers parts of the website only, its pages have no order, and the app of the template
is an empty start page. Someone who starts from the template cannot see what it can do, and has no
screens to reuse.

In scope: the design file, the screens and flows of a showcase app, the website and the docs.
Out of scope: building them. Every part is built later, after the owner approved the design, under
its own spec when it needs data, a permission or an Appwrite product the code does not use yet.

## The showcase app

**Mustard Seed**, a made-up app that shows what the template brings (Matthew 13:31-32: a small seed
grows into a tree with room for many). The name appears in the design only; `bun run new-app` sets
the real one.

## Behaviour

Numbered acceptance criteria of the design.

1. **One source.** One library file holds variables, components, patterns and feasts; area files
   (website, app and their prototypes) use it. A shared OpenPencil document holds about 24 MB,
   so one file cannot hold all screens.
2. **Built in layers.** Variables, then components, then patterns, then screens, then the
   prototype. A screen holds instances; anything used twice is a component, and components nest
   (a card holds button, icon and text components).
3. **Variables carry every choice.** `Accent` (default and seven feast colours), `Color mode`
   (Light, Dim, Dark), `Language` (English, German, Hebrew, Arabic, Japanese: very different
   lengths, scripts and directions; English and German ship first, issue #13) and `Layout`
   (corners and spacing). Phone, tablet and desktop widths are drawn as frames on "13 Sizes".
4. **Sign in.** Drawn with all states (empty, typing, loading, wrong input, too many attempts,
   offline): email and password, create account, magic link, email code with security phrase,
   phone code, passkey, OAuth (GitHub, Google, Apple, Microsoft, "more"), continue as guest and
   keep the data when signing up later, forgotten and new password, confirm email, second factor
   (authenticator app, email, phone, recovery code), setting up a second factor with QR code and
   recovery codes. Appwrite ships no ready-made sign-in screens: all of them are ours. What it does
   provide are the account methods behind them and the email templates.
5. **App screens.** Welcome, home with demo widgets, component gallery, lists with sync and
   history, files, team with invitations and roles, people online now, activity, search (command
   menu), settings (profile, security with sessions and passkeys, appearance, language,
   notifications, data and sync, export, delete account), help and feedback.
6. **Demo widgets** play with one backend function each and say which: counter and checklist
   (documents and sync), note with history (versions), upload (Storage), who is here (Presences),
   test notification (local, Messaging), server call (Functions), my preferences (account
   preferences).
7. **Overlays and states.** Confirm dialog, sheet (dialog on wide screens), dropdown, popover,
   tooltip, toast, command menu, banners (offline, update ready, confirm your email), empty,
   skeleton, error with retry, page not found. There is no cookie banner, because nothing sets a
   tracking cookie.
8. **Website and docs.** Home, features and one feature page, pricing, partners, solutions,
   support the project, privacy, imprint, not found. Header and footer are one component each.
   Changelog and feedback open the support portal. The docs have two tabs (Use and Build), a
   grouped sidebar and overview cards, as issue #119 plans them.
9. **Modes and language are switched at the top right**, in the account menu, signed in or out, and
   again in the settings. The mode is light until the user picks one. The language is the
   browser's until the user picks one. Users never pick the accent colour.
10. **Right to left** mirrors layout and direction arrows, not logos, clocks or media controls.
    Every component grows with longer text; nothing is cut off at 320 px or at 200 % text size.
    Fields have visible labels.
11. **Bible moments** are chosen by the developer (issue #97). Ten moments, each a small scene
    with its verse and season. Seven take a colour of the rainbow (Genesis 9:13) in order:
    Pentecost red, Sukkot orange, Easter yellow, Palm Sunday green, Hanukkah light blue,
    Christmas dark blue, Passover violet. Purim, Trumpets with Ascension and the Day of
    Atonement keep the app's colour. The colour is optional, and nothing changes by date.
    Christmas shows the nativity and a star, never snow: most of the world has no snow then. A
    moment sits on the start screens and nowhere over content; users can hide decorations, and
    motion stops with reduced motion.
12. **Motion** explains a change (menu opens, item added, saved, synced), takes 120 to 320 ms,
    never blocks input and is off with reduced motion.
13. **Every click has a result.** Each control in the prototype opens, changes or confirms
    something, or is listed on "00 Start here" as not clickable with the reason.

## Design

The pages are those of [Design first](../apps/website/content/docs/design.mdx), spread over
these files. They are named `<number>-<name>.fig`; the `design:` link above is the earlier single
document, kept until the new design is approved.

| File                                  | Holds                                                          |
| ------------------------------------- | -------------------------------------------------------------- |
| 1-mighty-design-library               | library: foundations, components, patterns, themes and feasts  |
| 2-website-pages                       | website pages on desktop and phone, home on three feasts       |
| 3-website-docs-sizes-languages        | docs, sizes (1280, 820, 320) and five languages of the website |
| 4-website-prototype                   | website click prototype with theme switching                   |
| 5-app-screens-and-sign-in             | app pages on desktop, sign-in steps and their states           |
| 6-app-phone-overlays-languages-themes | app on phone, overlays, languages, themes                      |
| 7-app-prototype                       | app click prototype                                            |
| 8-app-sign-in-prototype               | sign-in click prototype                                        |

The files are kept outside the repository until they are in the shared workspace. What OpenPencil's
preview cannot do is stated on "00 Start here" and covered by a clickable HTML preview, a private
page shared with the owner: going from any button to any screen (only tabs, menus and dialogs
switch content), checking typed values, signing in with made-up data, and switching mode or
language on click. The preview also shows Hebrew, which OpenPencil draws as empty boxes. It is a
picture of the behaviour, not app code, and is thrown away once the app is built.

Known gaps against the criteria: the languages are fixed frames and the prototypes do not switch
them; in the sign-in prototype only email link, GitHub, passkey and guest lead on; the theme switch
of the app prototype covers the start page; text at 200 % is not drawn.

## Algorithm

Order of work, each step checked before the next:

1. Keep a named version of the current file and delete nothing until its replacement is approved.
2. In the library file, create the variable collections, then the components and patterns, and
   publish it as the library `mighty-design`.
3. Create the area files, each using that library, draw their screens, then copy screens into
   mode, language and size frames.
4. Build the prototype files from instances and click through every flow of criterion 4, 5 and 7.
5. Run the lint and overlap checks and look at an export of every page.

## Abstraction

Component names match the code: shadcn/ui names for primitives (specs/0102-ui-components.md),
Tabler names for icons. Appwrite stays behind the interfaces of `packages/data`
(`AccountService` grows one method per sign-in way when it is built).

## Security

The design holds made-up data only: example.com addresses, no real names, keys or domains. Sign-in
screens never tell whether an address has an account. Recovery codes are shown once.

## Performance

Screens are drawn so that the build can stay light: scripts for decorations, 3D and the passkey or
QR parts load only when shown. IBM Plex Sans Hebrew covers Latin and Hebrew; Arabic and Japanese use
system fonts, so no large font file is shipped.

## Verification

| Criteria | Proof                                                                                                 |
| -------- | ----------------------------------------------------------------------------------------------------- |
| 1, 2     | page and component list of the library; the area files use its components and draw none of them again |
| 3, 9, 10 | export of one screen in each mode, language and width                                                 |
| 4 to 8   | export of each screen page                                                                            |
| 11, 12   | theme page and preview with reduced motion                                                            |
| 13       | click-through of the prototype and of the HTML preview, listed per flow                               |

The owner approves with the label `design: approved` on issue #112 (and on #13, #16, #97 and #99,
whose screens are part of these files). The approval covers all eight files as handed over: the
owner saves a named version of each in OpenPencil, and the names are added here.
