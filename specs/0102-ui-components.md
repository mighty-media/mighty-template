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
   It is exported from the package entry, and apps import it from `@repo/ui` only.
3. An added component follows the theme (colours, corner radius, shadows, fonts) without edits to
   the component.
4. Every shared component works with keyboard and screen reader. With "reduce motion" switched on,
   its transitions do not move.
5. Only one library of this kind is used: importing Radix fails a check.
6. Icons are Tabler Icons only.
7. Components make no requests and work offline and on every platform the app runs on.

## Design

Nothing visible changes (`design: none`). Later designs name their parts like the components in
the code.

## Algorithm

1. Set `packages/ui/components.json` to a Base UI style (`base-nova`), keeping Tabler as the icon
   library. No shadcn component has been added yet, so nothing has to be migrated. Its aliases use
   the package's own name (`@repo/ui/components`, `@repo/ui/lib`), with matching `exports` in
   `package.json`, so that TypeScript and both app builds resolve generated imports.
2. In `packages/ui/src/styles.css`, define every name shadcn components use, from the theme values,
   in this one place:

   | shadcn name                                                                                        | Value                                                        |
   | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
   | `background`                                                                                       | surface                                                      |
   | `card`, `popover`                                                                                  | raised                                                       |
   | `foreground`, `card-foreground`, `popover-foreground`, `secondary-foreground`, `accent-foreground` | text                                                         |
   | `primary`, `ring`                                                                                  | brand                                                        |
   | `primary-foreground`                                                                               | on-brand                                                     |
   | `secondary`, `muted`, `accent` (hover background)                                                  | surface mixed with 8 % text                                  |
   | `border`, `input`                                                                                  | line                                                         |
   | `destructive`, `destructive-foreground`                                                            | a red with AA contrast, white in light and dark text in dark |
   | `radius`                                                                                           | 0.5 rem, cards 0.75 rem                                      |
   | `shadow`                                                                                           | none; floating parts `0 8px 24px` black at 40 %              |

   Chart and sidebar names follow when such a component is added. The theme spec may override any
   value; until then these are the values.
3. `muted` means a text colour here and a background in shadcn. Rename ours to
   `muted-foreground` in every use and give `muted` shadcn's meaning.
4. Replace button, input and card with the shadcn versions, keeping their current sizes, variants
   and exported names. Every component added later is exported from `src/index.tsx` in the same way.
   Component transitions use Tailwind's `motion-safe:` variant.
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

Libraries in `packages/ui`, pinned to exact versions, each adopted only once its release is 14 days
old:

| Library                    | Version | Licence    | State                                   |
| -------------------------- | ------- | ---------- | --------------------------------------- |
| `@base-ui/react`           | 1.10.0  | MIT        | in the lockfile through Fumadocs        |
| `class-variance-authority` | 0.7.1   | Apache 2.0 | in the lockfile through Fumadocs        |
| `@tabler/icons-react`      | 3.62.0  | MIT        | used by the app, now also declared here |
| `tailwind-merge`           | 3.7.3   | MIT        | new, so that a caller's class wins      |

Way back: the copied components are our own code and can be rewritten one at a time.

## Security

The libraries run in the browser with no network access of their own. Components render text
through React, which escapes it; no HTML is injected. Versions are pinned and covered by the
existing dependency checks. No personal data.

## Performance

Only imported components are bundled. Base UI is already in the website's dependencies; the app
gains its code for the parts it uses, loaded with the app and not fetched at run time. Measured on
the versions above (minified and gzipped, without React): button and input with the two helpers
about 15 KB; with dialog, tabs, menu, accordion, select and navigation menu added about 101 KB.
A heavy user downloads this once per release, after which it comes from the cache; on the desktop
and phone apps it is part of the install. There is no work while idle and no extra battery use. No
animation library is added for components: transitions are CSS. No requests or function
executions.

## Verification

| Criteria | Test                                                                                        |
| -------- | ------------------------------------------------------------------------------------------- |
| 1        | existing browser tests of app and website, and the accessibility check in light and dark    |
| 2, 5, 6  | unit test over imports and `components.json`                                                |
| 3        | unit test that every shadcn variable is defined from a theme value; browser test on colours |
| 4        | accessibility check, keyboard test and a "reduce motion" test for each component as added   |
| 7        | the browser tests run without a backend; app builds for web and native                      |
