---

issue: 99
status: draft
design: pending
---

# A pricing page says that everything is free

## Problem

People cannot see what the app costs. Many expect that nothing is free and fear that they pay with
their data instead. Out of scope: paid plans, payments inside the app and comparison pages.

## Behaviour

1. Every app has a `/pricing` page, linked as "Pricing" in the website header, the phone menu and
   the footer. It is prerendered, has title, description and canonical URL and is found by the
   site search.
2. The page says that the price is 0 € for every feature, without trial, card or paid tier. A
   switch between monthly, yearly and forever always shows 0 € with its own line.
3. On the first view the plan names Basic, Pro and Premium are struck through, then 0 € appears,
   once. With reduce motion or without JavaScript, 0 € and the Monthly line show right away. No
   struck price that never existed is shown, because that misleads.
4. The page says why it is free, with Bible quotations that stand in `VALUES.md`, word for word
   and with their reference.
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
components (price switch, promise card, proof step, support card), desktop page, phone page and
the price flow. Header and footer are those of spec 0087; colours follow the collections "Site"
and "Accent". Motion (from spec 0087) animates the price.

## Algorithm

A static route renders the page from fixed texts and `app.config.json`. The switch is local state.
The entry effect runs on the client over markup that already shows the result.

Alternative: a docs page in Fumadocs needs no route, but cannot show this layout.

## Abstraction

Only `apps/website` gets the route and its components. `app.config.json` gets `supportUrl` and
`repositoryUrl`; `scripts/identity.ts` sets them for a new app (support empty). No pricing data
model: there is one price. The page is built on the header and footer of spec 0087, so that spec
comes first.

## Security

No input, no personal data, no request to another origin: Ko-fi and GitHub are plain links, no
widget or badge. The promises are duties of whoever runs the app; `SETUP.md` tells the maker of a
new app to check them before publishing, and a later feature that breaks one changes the page in
the same pull request (row in `TOGETHER.md`).

## Performance

One static page, no queries and no function executions. Only the price effect needs script.

## Verification

Browser tests for criteria 1 to 3, 5 to 9 (also with reduce motion and without JavaScript); a test
that each quotation on the page is in `VALUES.md` for 4; unit tests of `identity` for 8; a browser
test of the app's privacy page for 10.
