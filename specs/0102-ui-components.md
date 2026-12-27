---

issue: 102
status: approved
design: none
---

# Shared components on shadcn/ui with Base UI

## Problem

`packages/ui` has a button, an input and a card, written by hand. Menus, tabs, dialogs and
accordions need focus handling, keyboard control and screen reader support that is costly to get
right by hand. `components.json` still names an old shadcn style, and shadcn's colour names do
not match ours, so a component added today would not follow the theme.

Out of scope: a new look, adding components before a feature needs them, replacing the
documentation theme (Fumadocs) and Radix.

## Behaviour

Numbered acceptance criteria.

1. Button, input and card look and work as before, in light and in dark.
2. A shared component is added with the shadcn command inside `packages/ui` and uses Base UI.
   Apps import it from `@repo/ui` only.
3. An added component follows the theme (colours, corner radius, shadows, fonts) without edits to
   the component.
4. Every shared component works with keyboard and screen reader and stays usable with "reduce
   motion".
5. Only one library of this kind is used: importing Radix fails a check.
6. Icons are Tabler Icons only.
7. Components make no requests and work offline and on every platform the app runs on.

## Design

Nothing visible changes (`design: none`). Later designs name their parts like the components in
the code.

## Algorithm

1. Set `packages/ui/components.json` to a Base UI style (`base-nova`), keeping Tabler as the icon
   library. No shadcn component has been added yet, so nothing has to be migrated.
2. In `packages/ui/src/styles.css`, define shadcn's variable names from the theme values, in this
   one place: background, foreground, card, popover, primary, border, input, ring, radius and
   shadows.
3. `muted` means a text colour here and a background in shadcn. Rename ours to
   `muted-foreground` in every use and give `muted` shadcn's meaning.
4. Replace button, input and card with the shadcn versions, keeping their current sizes, variants
   and exported names.
5. Add a test that fails on an import of Radix or of an icon library other than Tabler.

Alternatives: **Radix** is maintained and supported by shadcn, but the website would then carry
it beside the Base UI that Fumadocs brings. **Writing everything by hand** needs no library, but
focus and keyboard handling would be ours to get right and to maintain. **Editing each added
component** to our colour names instead of step 2 has to be repeated on every update.

The theme spec (issue #97) decides where theme values come from; step 2 only names them for the
components, so either spec can be built first.

## Abstraction

Only `packages/ui` knows about Base UI and shadcn. `apps/app` and `apps/website` import
components from it, so the library underneath can be replaced without touching them. No package
is added or moved.

Libraries in `packages/ui`, pinned: `@base-ui/react` in the version the lockfile already holds
through Fumadocs (1.10.0, MIT), `class-variance-authority` (also already there, Apache 2.0) and
`tailwind-merge` (new, MIT), so that a class passed by a caller wins over the default. Each is
adopted only once its release is 14 days old. Way back: the copied components are our own code
and can be rewritten one at a time.

## Security

The libraries run in the browser with no network access of their own. Components render text
through React, which escapes it; no HTML is injected. Versions are pinned and covered by the
existing dependency checks. No personal data.

## Performance

Only imported components are bundled. Base UI is already in the website's dependencies; the app
gains its code for the parts it uses, loaded with the app and not fetched at run time. No
animation library is added for components: transitions are CSS. No requests or function
executions.

## Verification

| Criteria | Test                                                                                          |
| -------- | --------------------------------------------------------------------------------------------- |
| 1        | existing browser tests of app and website, and the accessibility check in light and dark      |
| 2, 5, 6  | unit test over imports and `components.json`                                                  |
| 3        | unit test that every shadcn variable is defined from a theme value; browser test on colours   |
| 4        | accessibility check and keyboard browser test for each component as it is added               |
| 7        | the browser tests run without a backend; app builds for web and native                        |
