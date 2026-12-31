---

issue: 97
status: draft
design: https://cloud.openpencil.dev/documents/1b7120de-3f5d-4933-893d-270eb5696079
---

# One main colour, from which every colour mode follows

## Problem

The shades of the main colour are written into the styles once, when `bun run new-app` creates an
app. Changing `brandColor` later does not reach them. The dim mode of the design does not exist, the
app follows the system instead of starting light, and there is no way to show a Bible moment.

Fonts, corner radius and shadows already have one home (spec 0102).

Out of scope: users picking a colour or theme; a theme editor; switching by date; syncing the mode
between devices or between the website and app addresses; documentation diagrams and app icons.

## Behaviour

Numbered acceptance criteria.

1. The developer sets the main colour in one place, `brandColor` in `app.config.json`. After a
   build, website, docs and app follow it in every mode. No other file is edited. The template's own
   colour is `#0f6b62`, a deep teal.
2. Only the light colour is chosen. Dim and dark follow from it by a fixed rule, and text keeps a
   contrast of at least 4.5:1 (WCAG AA) in all three modes, whatever colour is set.
3. Users choose light, dim or dark in the profile menu at the top right, signed in or out, and in
   the settings. They never choose the colour.
4. Without a choice the mode is light, whatever the system says. A choice survives a reload and
   applies before the first paint. A blocked storage or an unknown value, including the former
   `system`, gives light. Other open tabs of the same site follow a change.
5. The developer may name one Bible moment of [spec 0112](0112-template-design.md), criterion 11,
   as `moment` in `app.config.json`. A moment with a colour replaces the main colour by the same
   rule. Easter brings its own pair, `#7a6c05` and `#d3bc09`.
6. A moment's scene shows its verse, in English from the Berean Standard Bible and in other
   languages as the reference only. It covers no text or control, is hidden from screen readers,
   stands still with reduced motion, and users can hide it.
7. An unknown moment or an invalid colour stops the build with a clear error.

## Design

The design is one file (spec 0112): the variables `Accent` and `Color mode`, the mode choice in the
account menu and the page of the moments. The owner approves it there.

## Algorithm

1. Light: the chosen colour, moved towards black in 2 % steps until it reaches 4.5:1 on `#ffffff`,
   `#fafafb`, `#f1f1f1` and its own 10 % tint. This is `accessibleShade`, unchanged.
2. Dim and dark: the light colour in OKLCH with lightness 0.76 and the same hue; chroma is reduced
   only until the colour exists in sRGB.
3. Tints: 10 % of the mode's brand colour mixed into the raised surface of that mode. Text on the
   brand colour is `#ffffff` in light and `#19191c` in dim and dark.
4. Neutral colours are fixed per mode, as drawn. Only the brand colour and what derives from it
   depends on the developer's choice.
5. The build computes these values and writes them as CSS variables. `bun run new-app` stops
   writing shades into the styles.
6. Dim and dark set the `dark` class on `<html>`, dim also `data-mode="dim"`. A small script in
   `<head>` reads the stored choice before the first paint; choosing stores it, updates `<html>`
   and the `theme-color` meta tag; the `storage` event applies changes from other tabs.
7. A moment's scene is loaded only when `moment` names it, and animated with CSS.

Alternatives: shades picked by hand need several values and can miss the contrast rule. CSS
relative colours would work in the browser but cannot be checked for contrast at build time.

## Abstraction

`packages/ui` holds the colour rule (moved from `scripts/lib/color.ts`, which imports it), the mode
functions and the moments. The website uses these mode functions instead of those of Fumadocs.
No package or library is added.

## Security

The stored choices are untrusted: only `light`, `dim`, `dark` and a fixed value that hides scenes
are accepted, so nothing from storage reaches CSS or HTML. Colour and moment come from the
repository and are checked at build time. Nothing is sent or logged.

## Performance

Colours are computed at build time and add well under 1 KB. A scene is loaded only when named,
animates `transform` and `opacity` only and uses a fixed, small number of elements. No requests,
function executions or database use.

## Verification

| Criteria | Test                                                                                        |
| -------- | ------------------------------------------------------------------------------------------- |
| 1, 5     | unit tests of the computed variables with and without a moment; browser test on colours     |
| 2        | unit test over many hues, black and white: contrast on every background of every mode       |
| 3, 4     | unit tests of reading, applying and the head script; browser tests with reload, keyboard    |
| 6        | browser tests with reduced motion, hidden scenes, a click beside a scene, and accessibility |
| 7        | unit tests of the config check                                                              |
