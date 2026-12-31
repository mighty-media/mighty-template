---

issue: 87
status: approved
design: pending
---

# The website shows what the app can do

## Problem

Visitors, users and contributors find no place that says what the app can do today. Specs record
changes, not the current state: a later spec can replace parts of an earlier one. Out of scope:
the pricing, solutions and partners pages, themes and languages (their own specs),
roadmap (the support portal), changelog (release notes) and comparison pages.

## Behaviour

1. Every feature has one file with a title, one sentence, an icon, a group, a text for users and,
   where there is one, its specs. It can have a picture and be marked as a highlight.
2. `/features` lists all features by group; each links to `/features/<name>`. The top bar links
   to `/features`. On narrow screens the cards stack in one column.
3. The start page shows the features marked as highlights and links to `/features`.
4. Feature pages are prerendered, have title, description and canonical URL and are found by the
   site search.
5. A feature file appears with the release that brings the feature, because the website is built
   from `main`. Planned features are not listed.
6. With no feature file, `/features` says that there is nothing to show yet and the start page has
   no feature section. A file with a missing or unknown field fails the build and names it.
7. A `feat:` pull request that changes no feature file is refused by `gate`, unless it says why.
8. The template ships one placeholder feature.
9. Every public page of the website has the same header and footer, laid out like the ones of
   appwrite.io. The header has a features menu with the features by group, solutions, partners,
   pricing, docs, changelog, GitHub, the language choice, the profile menu and the app. The footer
   has link columns, the roadmap among them, and a bottom bar with the legal links. A link to a
   page that does not exist, and changelog and roadmap without a support portal, are not shown.
10. The profile menu switches between light, dim and dark; light is the default. The language is
    the browser's until the visitor picks another. Visitors cannot choose colours or fonts; the
    developer of the app sets them in one place.
11. On narrow screens the header becomes a menu button and the footer columns fold.
12. Header, menus, cards and footer mirror for right-to-left languages and grow with longer text:
    nothing is cut off or overflows, down to a width of 320 px.
13. The menu, cards and page sections move gently, and on the start page the highlighted features
    light up one after another while scrolling. With "reduce motion" switched on, nothing
    moves. Without JavaScript all content and links are still there.

## Design

Drawn in OpenPencil as part of the design of the whole template app
([mighty-template · Dev](https://cloud.openpencil.dev/documents/17cd272a-d0a2-47c2-914d-18dd77cd7394)).
Nothing visible is built before the owner has approved it with `design: approved` on the issue.

The design uses the names the code uses:

| Design                  | Code                                                                |
| ----------------------- | ------------------------------------------------------------------- |
| `Button`, `Card`, input | `Button`, `Card`, `Input` of `@repo/ui` (shadcn/ui on Base UI)      |
| `Icon/<name>`           | `Icon<Name>` of `@tabler/icons-react`                               |
| Colours                 | the tokens of `@repo/ui`, such as `background`, `card` and `border` |

## Algorithm

At build time the website reads `apps/website/content/features/*.mdx` as a second Fumadocs
collection, checks the fields, groups and sorts by group and title, and prerenders the pages.

Alternatives: rendering `specs/` directly needs no new file, but shows visitors internal text about
security and algorithms and outdated parts. Generating texts from specs or commits with AI needs
review of every change and can claim what the app does not do.

## Abstraction

Only `apps/website` gets a collection, two routes and the header and footer (#36 builds on them).
Menus and other controls come from shadcn/ui in `@repo/ui`.
`gate` gets one rule, and `TOGETHER.md` one row. The app does not read the catalogue; that waits
for a second use.

One new library, asked for by the owner: [Motion](https://motion.dev) (formerly Framer Motion,
MIT), pinned to a release at least 14 days old, used only in `apps/website`. The alternative, CSS
transitions, needs no library but makes entry, exit and staggered effects hand-written code. Cost:
more JavaScript on the website and one more dependency to update. Way back: the effects live in
few components, which can return to CSS.

## Security

The files are reviewed content in the repository and rendered at build time. No user input, no
personal data, no third-party requests.

## Performance

Static pages and no extra requests at run time. Build time grows with the number of features.
Motion loads only the features in use, so that the page speed check stays green.

## Verification

Browser tests for criteria 2 to 4, the empty state of 6 and 9 to 13; unit tests for the field check (6) and
the `gate` rule (7); the build for 5 and 8.
