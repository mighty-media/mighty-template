---

issue: 99
status: approved
design: approved
---

# A pricing page says that everything is free

## Problem

People cannot see what the app costs. Many expect that nothing is free and fear that they pay with
their data instead. Out of scope: paid plans, payments inside the app and comparison pages.

## Behaviour

1. Every app has a `/pricing` page, linked as "Pricing" in the website header, the phone menu and
   the footer. It is prerendered, has title, description and canonical URL and is found by the
   site search.
2. The page reads as one story: "They said nothing is free. They were wrong!", that the service is
   free just as eternal life is God's free gift, and the four points free to use, no hidden fees,
   completely open, you are the user and not the product. It names no amount and no currency.
3. A three-dimensional gift opens on tap or click and shows "Premium". It works with a keyboard.
   With reduce motion it opens without movement; without JavaScript it shows open. The page says
   that everyone gets Premium, always and for free, and crosses nothing out.
4. The gospel is named with Romans 6:23 and Ephesians 2:8, word for word from the Berean Standard
   Bible (public domain), with reference and translation. A person approves this wording.
5. The page promises: data is never sold; no ads, tracking cookies, third-party fonts or scripts,
   or screen recordings; data is saved on the device first; account and data can be deleted.
   It does not promise "no statistics" or end-to-end encryption.
6. The page invites to check: read the code, host it yourself, keep every feature for free. It
   says that a server of your own costs what its provider charges.
7. The page invites to support by prayer, a gift or help. "I will pray" thanks the visitor on the
   page; nothing is sent or counted.
8. Without a support address the gift card is absent. Without a repository address "Read the
   code" and the GitHub button are absent. The template's support address is
   `https://ko-fi.com/blessed49`; `new-app` empties it, so that no app collects money for another.
9. On narrow screens everything stands in one column.
10. The app's privacy page names what the server stores: email address, profile, its earlier
    versions, the device that wrote them and the sign-in sessions Appwrite keeps.

## Design

Page "Pricing" in
[mighty-template · Dev](https://cloud.openpencil.dev/documents/17cd272a-d0a2-47c2-914d-18dd77cd7394):
components (gift, pillar, verse, Premium pass, promise card, proof step, support card, question),
desktop and phone page, both also in the panel "Pricing" of the clickable prototype. Header, footer
and text, icon and button components are those of spec 0087 (feature pages,
[pull request #88](https://github.com/mighty-media/mighty-template/pull/88)); colours and fonts follow the
collections "Site" and "Theme". Motion (from spec 0087) moves the sections and the gift.

## Algorithm

A static route renders the page from fixed texts and `app.config.json`. The open gift and the open
answers are local state. The search index in `routes/api.search.ts`, built from the docs
today, gets an entry for `/pricing`. The gift is drawn with CSS 3D transforms or SVG, not with a 3D engine,
so that the page stays light.

Alternative: a docs page in Fumadocs needs no route, but cannot show this layout.

## Abstraction

Only `apps/website` gets the route and its components. `app.config.json` gets `supportUrl` and
`repositoryUrl`; The `app.config.json` rewrite in `scripts/identity.ts` sets both for a new app: `supportUrl`
empty, `repositoryUrl` the new repository on GitHub, or empty without one. No pricing data
model: there is one price. The page is built on the header and footer of spec 0087, so that spec
comes first: it is built after pull request #88 is merged.

## Security

No input, no personal data, no request to another origin: Ko-fi and GitHub are plain links, no
widget or badge. The promises are duties of whoever runs the app; `SETUP.md` tells the maker of a
new app to check them before publishing, and a later feature that breaks one changes the page in
the same pull request (row in `TOGETHER.md`).

## Performance

One static page, no queries and no function executions. Only the gift and the questions need script.
For a heavy user each visit costs one prerendered page and the website's shared files, which the
browser caches: no image, no 3D engine, no new library and no request to another origin. The server
does no work per request beyond sending files, which is the least a page can cost.

## Verification

| Criterion | Test                                                                                                               |
| --------- | ------------------------------------------------------------------------------------------------------------------ |
| 1         | `apps/website/e2e/pricing.spec.ts`: "is linked, prerendered and found by search"                                   |
| 2         | same file: "tells the story and names no amount"                                                                   |
| 3         | same file: "opens the gift by keyboard, with reduce motion and without script"                                     |
| 4         | `apps/website/e2e/pricing.spec.ts`: "quotes the licensed text word for word"                                       |
| 5, 6      | same file: "shows the promises and the ways to check them"                                                         |
| 7         | same file: "thanks for a prayer without sending a request"                                                         |
| 8         | same file: "hides what has no address"; `scripts/test/identity.test.ts`: "sets the support and repository address" |
| 9         | `apps/website/e2e/pricing.spec.ts`: "stands in one column on a phone"                                              |
| 10        | `apps/app/e2e/privacy.spec.ts`: "names everything the server stores"                                               |
