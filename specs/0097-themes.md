---

issue: 97
status: draft
design: https://cloud.openpencil.dev/documents/17cd272a-d0a2-47c2-914d-18dd77cd7394
---

# One central theme, chosen by the developer

## Problem

An app made from the template has one hard-wired look: changing its colour or font, or dressing it
up for a feast such as Christmas or Easter, means editing styles in several places. Light or dark is only reachable
in the app settings, and website and docs handle it differently from the app.

Out of scope: letting users pick a colour; a theme editor; switching themes by date; syncing light
or dark between devices or between the website and app addresses; recolouring the documentation
diagrams and installed app icons.

## Behaviour

Numbered acceptance criteria.

1. The developer picks the theme of an app in one place. Website, docs and app follow it
   completely: colours, tints, shadows, glows, corner radius, fonts and seasonal decoration. This includes components added later from shadcn/ui and the Fumadocs pages of the docs.
2. A theme may bring one brand colour, else it keeps the app's. Every shade is derived from it, in light, dim and dark. Text and
   controls use shades that meet criterion 9; decoration may use the pure colour.
3. Fonts are part of the theme: one for text and one for large headings, both IBM Plex Sans Hebrew
   unless a theme says otherwise. Fonts are bundled, never loaded from elsewhere.
4. The template brings the default theme (the app's own colour) and ten feast themes as add-ons
   (table below). Each tells its Bible story in a small scene with a verse and the season it
   happened in. Seven take a colour of the rainbow, three keep the app's colour. No scene uses
   snow, which Christmas does not mean everywhere. English shows the verse from the Berean
   Standard Bible, other languages show the reference only. No feast theme is active unless the
   developer picks it, and nothing changes by date.

   | Colour     | Theme id    | Feast                         | Story                     | Verse                 |
   | ---------- | ----------- | ----------------------------- | ------------------------- | --------------------- |
   | red        | `pentecost` | Pentecost (Shavuot)           | each hears their language | Acts 2:4              |
   | orange     | `sukkot`    | Sukkot, feast of booths       | booths and living water   | John 7:37             |
   | yellow     | `easter`    | Easter                        | cross, empty tomb, risen  | Luke 24:6             |
   | green      | `palm`      | Palm Sunday                   | Jesus on the donkey       | John 12:13            |
   | light blue | `hanukkah`  | Hanukkah, feast of dedication | Jesus in the temple       | John 10:22            |
   | dark blue  | `christmas` | Christmas                     | nativity and star         | Luke 2:11             |
   | violet     | `passover`  | Passover                      | through the sea           | Exodus 14:14          |
   | app's own  | `purim`     | Purim                         | Esther before the king    | Esther 4:14           |
   | app's own  | `trumpets`  | Trumpets with Ascension       | trumpets, Jesus taken up  | Psalm 47:5, Acts 1:11 |
   | app's own  | `atonement` | Day of Atonement, no motion   | the one sacrifice         | Hebrews 9:12          |

5. Adding a theme is one entry in one file, plus one file if it has a new decoration.
6. Decoration stays small and calm: it never covers text or controls, never blocks a click,
   is hidden from screen readers and stands still when the user
   asks for reduced motion. Users can hide decorations.
7. Users choose light, dim (half dark) or dark in the profile menu at the top right and in the
   settings; signed out, the same menu is there. There is no colour choice for users.
8. Without a choice the mode is light, whatever the system says. A choice survives a reload and
   applies before the first paint. When storage is blocked or holds an unknown value, light
   applies. Other open tabs of the same site follow a change.
9. Every theme keeps text contrast of at least 4.5:1 (WCAG AA) in light, dim and dark.
10. An unknown theme name stops the build with a clear error.
11. The switch works with a keyboard and a screen reader and is at least 24 by 24 pixels.
12. Offline and without a backend everything above works.

## Design

Behaviour 1, 4 and 7 is drawn on the page **31 Themes and feasts** of `mighty-template · Dev` (link above): the
same screen under the themes in dark and light, the three modes (light, dim, dark), and the Christian scenes with their motion. The
design follows the split of the code: the variable set `Theme` (one mode per theme: brand, tints,
fonts, decoration) feeds the set `Site` (Light, Dim, Dark), and all shared components use only those.

## Algorithm

1. `packages/ui/src/themes.ts` lists the themes: id, optional brand colour, fonts, corner radius and decoration. The default takes the brand colour of `app.config.json`.
2. `app.config.json` names the active theme (`theme`). This is the one variable to change.
3. At build time the shades for light, dim and dark, the tint and the shadow are computed from the brand
   colour with the contrast rule that `bun run new-app` already uses, and written as CSS
   variables. Components only use the semantic names (`brand`, `surface`, `font-display` and so on). Fumadocs' names (`--color-fd-*`) get the same values; the names shadcn components expect are mapped to them in the component spec (issue #102).
4. A decoration is a small component that is loaded only when the active theme names it, and drawn
   with CSS animations.
5. The mode is light by default. Dim and dark set the `dark` class on `<html>`, dim also
   `data-mode="dim"`, which only raises the neutral colours. A small script in `<head>` reads the
   stored choice before the first paint; choosing writes it, updates `<html>` and the
   `theme-color` meta tag; the `storage` event applies changes from other tabs.
6. The website uses the same code instead of the theme handling of Fumadocs, so there is one.

Alternatives: hand-picked shades per theme need several values and can miss the contrast rule. A
theme library adds a dependency for a few lines. Computing shades in the browser costs work on
every visit. A date-based switch is left out until someone needs it.

## Abstraction

Only `packages/ui` knows themes: the list, the shade rule (moved from `scripts/lib/color.ts`, which
then imports it), the mode functions, the switch and the decorations. `apps/app` and
`apps/website` place them. No package is added or moved and no library is needed. A theme that needs more values (spacing, say) gets new fields in the same list.

## Security

The stored choices are untrusted: only `light`, `dim` and `dark` are accepted as mode and
only a fixed value hides decorations, so nothing from storage reaches CSS or HTML. The theme comes from constants in the repository. No personal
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
| 6        | browser test with reduced motion, hidden decorations and a click through them                                    |
| 7, 8     | unit tests of reading and applying and of the head script; browser tests with reload and a second tab            |
| 11       | browser tests by accessible name and keyboard, existing accessibility check in light, dim and dark               |
| 12       | the browser tests run without a backend                                                                          |

A further unit test fails when a component under `apps/*/src` or `packages/ui/src` writes a fixed
colour or font instead of a semantic one.
