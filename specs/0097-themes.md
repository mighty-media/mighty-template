---

issue: 97
status: draft
design: https://cloud.openpencil.dev/documents/17cd272a-d0a2-47c2-914d-18dd77cd7394
---

# Colour themes and light or dark with one click

## Problem

Visitors and users cannot change the colour, and light or dark is only reachable in the app
settings. An app made from the template has one hard-wired brand colour: adding a theme means
editing styles in several places, and website and docs handle light and dark differently from the
app.

Out of scope: themes that change fonts, shapes or spacing; a theme editor; syncing the choice
between devices or between the website and app addresses; recolouring the documentation diagrams
and installed app icons.

## Behaviour

Numbered acceptance criteria.

1. Website, docs and app offer the same two choices: a colour theme, and light, dark or system.
2. On wide screens the header shows one dot per colour theme and a light/dark button. One click
   on either changes the whole page at once, without reloading. The footer repeats the button.
3. On narrow screens the light/dark button stays in the header and the dots are in the menu.
4. The app settings offer system, light and dark and the colour themes by name.
5. The two choices are independent: changing one keeps the other.
6. A choice survives a reload and applies before the first paint, so nothing flashes.
7. Without a stored choice, the app's own brand colour and the system's light or dark apply. The
   system setting is followed while the page is open.
8. A stored value that is unknown (an old or removed theme) falls back to the default. When
   storage is blocked, switching still works until the page is closed.
9. Other open tabs of the same site follow a change.
10. Every theme keeps text contrast of at least 4.5:1 (WCAG AA) in light and in dark.
11. The switches work with a keyboard and a screen reader: each has a name and says whether it is
    selected. Each target is at least 24 by 24 pixels.
12. Adding a colour theme is one entry in one file. Nothing else needs editing.
13. Offline and without a backend everything above works.

## Design

Behaviour 2 to 5 is drawn on the page **Themes** of `mighty-template · Dev` (link above):
components (dots, light/dark button, appearance card) and the one-click flow on wide and narrow
screens. In the design, the colours are two independent sets of variables: `Site` (Dark, Light)
and `Accent` (one mode per theme), and `Site/Brand` and `Site/Tint` point into `Accent`. The code
follows the same split.

The names Rose, Blue, Green and Violet are placeholders. The first one is the app's own colour.

## Algorithm

1. `packages/ui/src/themes.ts` lists the themes: an id, a name and the brand colour as one shade
   for light and one for dark backgrounds. The first entry is the default; `bun run new-app`
   rewrites its two shades.
2. The list is turned into CSS rules, one per theme (`[data-accent="id"]`), which set
   `--brand-on-light` and `--brand-on-dark`. Tints are derived in CSS with `color-mix`.
3. Light or dark stays the `dark` class on `<html>`; the colour theme is the `data-accent`
   attribute. Components only use the semantic colours (`brand`, `surface`, `text` and so on).
4. A small script in `<head>` reads both values from `localStorage` and sets class and attribute
   before the first paint. Reading and writing is guarded against blocked storage and unknown
   values.
5. A switch writes the value, updates `<html>` and the `theme-color` meta tag. Listeners for the
   `storage` event and the system's colour scheme apply changes from outside.
6. The website uses the same code instead of the theme handling of Fumadocs, so there is one.

Alternatives: hand-written CSS per theme would list every theme twice (rules and switcher). A
theme library adds a dependency for what is a few lines. Computing shades in the browser costs
work on every visit, so shades are written down and a test checks them.

## Abstraction

Only `packages/ui` knows themes: the list, the apply and read functions, the head script and the
switch components. `apps/app` and `apps/website` place the components. No package is added or
moved and no library is needed. Not generalised: themes change the accent colour only; a theme
that needs more values gets new fields in the same list.

## Security

The stored values are untrusted: only ids from the list and the three modes are accepted, so
nothing from storage reaches CSS or HTML. The head script and the CSS are built from constants in
the repository. The choice is not personal data, stays on the device and is never sent or logged.

## Performance

Switching changes one class or attribute; the browser repaints without any request. The theme
rules add well under 1 KB, once. The head script reads two values from storage per page load. No
function executions, no database, no extra downloads.

## Verification

| Criteria  | Test                                                                                                          |
| --------- | ------------------------------------------------------------------------------------------------------------- |
| 5, 7, 8   | unit tests of reading and applying in `packages/ui`                                                           |
| 6, 8      | unit test that runs the head script with empty, unknown and blocked storage                                   |
| 10, 12    | unit test over the theme list: unique ids, contrast of every shade on every background                        |
| 1 to 4, 9 | browser tests in app and website: click a dot and the button, compare computed colours, reload, second tab    |
| 11        | browser tests by accessible name and keyboard, existing accessibility check in light and dark for every theme |
| 13        | the browser tests run without a backend                                                                       |

A further unit test fails when a component under `apps/*/src` or `packages/ui/src` writes a fixed
colour instead of a semantic one.
