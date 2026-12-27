---

issue: 87
status: draft
design: pending
---

# The website shows what the app can do

## Problem

Visitors, users and contributors find no place that says what the app can do today. Specs record
changes, not the current state: a later spec can replace parts of an earlier one. Out of scope:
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

## Design

[mighty-template · Dev](https://cloud.openpencil.dev/documents/17cd272a-d0a2-47c2-914d-18dd77cd7394),
group "Feature pages": start page with highlights, overview, feature page and empty overview.

## Algorithm

At build time the website reads `apps/website/content/features/*.mdx` as a second Fumadocs
collection, checks the fields, groups and sorts by group and title, and prerenders the pages.

Alternatives: rendering `specs/` directly needs no new file, but shows visitors internal text about
security and algorithms and outdated parts. Generating texts from specs or commits with AI needs
review of every change and can claim what the app does not do.

## Abstraction

Only `apps/website` gets a collection and two routes. `gate` gets one rule, and `TOGETHER.md` one
row. No new library or package. The app does not read the catalogue; that waits for a second use.

## Security

The files are reviewed content in the repository and rendered at build time. No user input, no
personal data, no third-party requests.

## Performance

Static pages and no extra requests at run time. Build time grows with the number of features.

## Verification

Browser tests for criteria 2 to 4 and the empty state of 6; unit tests for the field check (6) and
the `gate` rule (7); the build for 5 and 8.
