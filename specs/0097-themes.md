---

issue: 97
status: draft
design: https://cloud.openpencil.dev/documents/17cd272a-d0a2-47c2-914d-18dd77cd7394
---

# One central theme, chosen by the developer

## Problem

An app made from the template has one hard-wired look: changing its colour or font, or dressing it
up for Christmas or Easter, means editing styles in several places. Light or dark is only reachable
in the app settings, and website and docs handle it differently from the app.

Out of scope: letting users pick a colour; a theme editor; switching themes by date; syncing light
or dark between devices or between the website and app addresses; recolouring the documentation
diagrams and installed app icons.

## Behaviour

Numbered acceptance criteria.

1. The developer picks the theme of an app in one place. Website, docs and app follow it
   completely: colours, tints, shadows, glows, corner radius, fonts and seasonal decoration. This includes components added later from shadcn/ui and the Fumadocs pages of the docs.
2. A theme needs one brand colour. Every shade is derived from it, in light and in dark.
3. Fonts are part of the theme: one for text and one for large headings, both IBM Plex Sans Hebrew
   unless a theme says otherwise. Fonts are bundled, never loaded from elsewhere.
4. The template brings a default theme (the app's own colour), Christmas and Easter. Christmas shows the birth of Jesus (stable, star, manger) with falling snow and Luke 2:11. Easter shows the cross, the empty tomb and the risen Jesus with Luke 24:6. The verses are translated like every other text.
5. Adding a theme is one entry in one file, plus one file if it has a new decoration.
6. Decoration never blocks a click, is hidden from screen readers and stands still when the user
   asks for reduced motion.
7. Users switch light or dark with one click in the header, the footer and the settings (system,
   light, dark). There is no colour choice for users.
8. The choice survives a reload and applies before the first paint. Without one, or when storage is
   blocked or holds an unknown value, the system setting applies and is followed while open.
   Other open tabs of the same site follow a change.
9. Every theme keeps text contrast of at least 4.5:1 (WCAG AA) in light and in dark.
10. An unknown theme name stops the build with a clear error.
11. The switch works with a keyboard and a screen reader and is at least 24 by 24 pixels.
12. Offline and without a backend everything above works.

## Design

Behaviour 1, 4 and 7 is drawn on the page **Themes** of `mighty-template · Dev` (link above): the
same screen under the three themes in dark and light, and the Christian scenes with their motion. The
design follows the split of the code: the variable set `Theme` (one mode per theme: brand, tints,
fonts, decoration) feeds the set `Site` (Dark, Light), and all shared components use only those.

## Algorithm

1. `packages/ui/src/themes.ts` lists the themes: id, brand colour, fonts, corner radius and decoration. The default takes the brand colour of `app.config.json`.
2. `app.config.json` names the active theme (`theme`). This is the one variable to change.
3. At build time the shades for light and dark, the tint and the shadow are computed from the brand
   colour with the contrast rule that `bun run new-app` already uses, and written as CSS
   variables. Components only use the semantic names (`brand`, `surface`, `font-display` and so on). One mapping in `packages/ui` gives the names that shadcn/ui and Fumadocs expect (`--primary`, `--background`, `--border`, `--ring`, `--radius`, `--color-fd-*` and the rest) the same values, so no component needs adapting. shadcn/ui's `--muted` is a background and its text colour is `--muted-foreground`, so today's `muted` text colour is mapped to the latter.
4. A decoration is a small component that is loaded only when the active theme names it, and drawn
   with CSS animations.
5. Light or dark stays the `dark` class on `<html>`. A small script in `<head>` reads the stored
   choice before the first paint; a switch writes it, updates the class and the `theme-color` meta
   tag; the `storage` event and the system setting apply changes from outside.
6. The website uses the same code instead of the theme handling of Fumadocs, so there is one.

Alternatives: hand-picked shades per theme need several values and can miss the contrast rule. A
theme library adds a dependency for a few lines. Computing shades in the browser costs work on
every visit. A date-based switch is left out until someone needs it.

## Abstraction

Only `packages/ui` knows themes: the list, the shade rule (moved from `scripts/lib/color.ts`, which
then imports it), the light or dark functions, the switch and the decorations. `apps/app` and
`apps/website` place them. No package is added or moved and no library is needed. A theme that needs more values (spacing, say) gets new fields in the same list.

## Security

The stored light or dark value is untrusted: only the three known values are accepted, so nothing
from storage reaches CSS or HTML. The theme comes from constants in the repository. No personal
data, nothing is sent or logged.

## Performance

A theme costs nothing while running: its variables are computed at build time and add well under
1 KB. Decorations load only when used, animate `transform` and `opacity` only, use a fixed small number of
elements and stop with reduced motion. No requests, function executions or database use.

## Verification

| Criteria | Test                                                                                                             |
| -------- | ---------------------------------------------------------------------------------------------------------------- |
| 1, 4     | browser tests of app and website built with each theme: computed colours and fonts, decoration present or absent |
| 2, 9     | unit test over every theme: derived shades meet the contrast rule on every background                            |
| 3, 5, 10 | unit tests over the theme list: unique ids, bundled fonts, unknown name is an error                              |
| 6        | browser test with reduced motion, and a click through the decoration                                             |
| 7, 8     | unit tests of reading and applying and of the head script; browser tests with reload and a second tab            |
| 11       | browser tests by accessible name and keyboard, existing accessibility check in light and dark                    |
| 12       | the browser tests run without a backend                                                                          |

A unit test checks that every name of the mapping resolves to a theme value. A further unit test fails when a component under `apps/*/src` or `packages/ui/src` writes a fixed
colour or font instead of a semantic one.
