---

issue: 130
status: approved
design: pending
---

# Consent before anything optional runs, with c15t

## Problem

An app made from this template will add optional parts that store or read data on the visitor's
device: analytics, a support widget, embedded videos, advertising. Laws around the world restrict
that. The template can neither ask nor remember, prove or hold a part back.

The owner's rule: the apps serve the whole world, so where comparable laws differ, the strictest
one applies to every visitor.

Out of scope: the other legal duties (imprint, terms, privacy policy text, age rules and parental
consent, accessibility), IAB TCF and Google Consent Mode, and building the analytics or support
integrations themselves.

## Behaviour

1. There is one thing to ask for: `measurement`, which is Betterlytics. What the app needs to work,
   such as the chosen language and theme, is `necessary` and is never asked for. There are no
   marketing, advertising or embedded media parts; an app that wants one, or another analytics
   provider, changes this spec first. The support widget is a service the user asks for: nothing of
   it is loaded or stored until they open it, it keeps only what the conversation needs, and it says
   what it receives, with a link to the privacy page, so it needs no question.
2. Without analytics there is no pop-up, no privacy choices link and c15t is not loaded. The bare
   template is such an app.
3. Otherwise a first visit shows every visitor, wherever they are, a small pop-up with "No", "Yes"
   and "Details". "No" and "Yes" have the same size and style. Nothing is preselected, closing the
   pop-up is not consent, and the whole app, with its privacy and imprint pages, stays usable
   without consent. Without an answer, the next visit asks again.
4. The pop-up names the purpose and who receives the data, in as few words as possible. "Details"
   opens the dialog, which says what is counted, the recipient's country and that nothing else is
   asked for, and links to the privacy and imprint pages. It shows only two things: "Necessary"
   (always on) and "Analytics" (off).
5. Nothing of an optional category is loaded, requested or stored before consent to it.
6. "Your privacy choices" in the website footer and in the app's settings opens the dialog at any
   time, with "No" one step away. Withdrawing consent stops the part in every open tab,
   also while the part is still loading.
7. The choice survives a restart, also without network. After 6 months, or when its description or
   analytics settings change, the pop-up asks again, and not earlier after a refusal.
8. A browser that sends Global Privacy Control or Do Not Track counts as a refusal of
   `measurement`, also against an earlier consent stored on the device.
9. Every "Yes" and every withdrawal is recorded on the app's own server, so that consent can be
   proven. A "No" stays on the device and sends nothing. A choice made offline applies at once and
   is sent later.
10. Without a configured backend no consent can be proven, so no optional part is switched on.
11. Pop-up and dialog come in every language of the app, including right-to-left ones, follow the
    theme (light and dark), and work with keyboard and screen reader.
12. If stored choices cannot be read (blocked storage), everything optional stays off and the app
    works as before.
13. A part can only be switched on if the privacy page describes it.
14. The pop-up says, and no more than this: "You are not the product." / "May we count what gets
    used, with Betterlytics, to make the app better?" / "You don't trust this? Choosing No has no
    downsides for you." Next to "Details" stands "Change any time", because consent law wants the
    right to withdraw named before the answer. Every statement in it must be true for the app.

## Design

To be drawn in OpenPencil after these criteria: a small pop-up (a card in a corner on desktop, a
low sheet on phones) that looks light, with translucency, blur and a gentle entrance, without
movement when "reduce motion" is set and with readable contrast on any background; the dialog with
its two entries; light and dark, one right-to-left view, and the two places that reopen the dialog.

## Algorithm

1. Analytics is described in one place: how to start and stop it, the origins it needs and its
   description (purpose, recipient, country), which dialog and privacy page show. It is switched
   on only when `ANALYTICS_URL`, `ANALYTICS_SITE_ID` and a backend are configured.
2. Otherwise stop.
3. Else load c15t lazily, after the page is usable, with one opt-in rule for every visitor. There
   is no location lookup. A `custom()` transport resolves the rule on the device and saves choices.
4. For a "Yes" the record is first put in a queue on the device, and only then is the choice saved
   and applied, so that no consent exists without its record. A withdrawal applies at once, even if
   its record cannot be queued: stopping matters more than its proof. The record is sent to the
   Rust function: random id of the choice, time, the answer, version, language, platform. The
   function stores it once (the id makes a repeat harmless) and deletes records after 3 years, the
   German limitation period. The version is derived from the description and the analytics settings
   (address, site id, origins), so any change to them asks again.
5. Analytics is allowed when it was accepted for the current version and no privacy signal refuses
   it. Right before anything of it runs or sends, it reads the stored choice again, not a copy in
   memory, so a load that finishes late or a withdrawal in another tab stops it. A change from
   another tab arrives through c15t's storage event and stops it at once. Clear what it stored
   where it can name it; reload the page only if a script cannot be stopped otherwise.

Alternatives for where the choice is recorded:

| Option                                            | For                                         | Against                                                                 |
| ------------------------------------------------- | ------------------------------------------- | ----------------------------------------------------------------------- |
| **Own record through the Rust function (chosen)** | proof in our PostgreSQL, no new service     | an endpoint that anonymous visitors write to; more to build and protect |
| `local()`: on the device only                     | nothing to build, no request                | no proof of consent, which GDPR Article 7(1) asks for                   |
| Self-hosted `@c15t/backend`                       | proof, c15t's own policies and audit fields | another service and database to run, update and back up                 |
| Hosted by c15t's company                          | least work                                  | visitor data goes to a third party from the UI, which is forbidden      |

Alternatives to c15t: `vanilla-cookieconsent` and Klaro are smaller but not made for React, so
their look and accessibility would be kept apart from the design system. A banner of our own
means keeping expiry, versioning and privacy signals correct ourselves.

**Cost of keeping it:** one library to update. **Way back:** parts only know the small consent
interface below, so removing c15t changes one folder; stored choices are then asked again.

## Abstraction

- `packages/core`: the pure rules (whether an app has something to ask, what is allowed).
- `packages/ui`: the only place that imports c15t. Exports a provider, `useConsent()` and a
  function that opens the settings. Pop-up and dialog use `@repo/ui` components over c15t's
  headless hooks, with texts from `messages/`.
- `packages/data`: sends and queues the records. `functions/api` stores them, in a new table added
  by a migration.
- One new third-party dependency: `@c15t/react` (Apache 2.0, compatible with EUPL 1.2), pinned to
  3.3.0, or a later version once it is 14 days old. No new package in this repository and no new
  service.
- Not generalised: no category system, no regional rules, no vendor list, no second consent library
  behind an interface.

## Security

- The stored choice is untrusted input. Anything unreadable counts as refused.
- The record endpoint is the one place where a visitor writes without an account. It only inserts,
  never reads, updates or returns records, accepts a small fixed shape with known values, and is
  rate limited.
- A record holds no name, account, IP address or device fingerprint.
- A part is loaded only from its own origins. The web content security policy allows exactly the
  origins of the listed parts, built from the same list. The native app allows no foreign script,
  so a part that needs one is not listed there until its own spec widens that policy. No inline
  script from configuration.
- A browser test proves that c15t itself sends nothing to anybody else.

## Performance

- Without optional parts: no bytes, no requests, no work.
- With them: about 70 kB gzipped of JavaScript (measured with 3.3.0, without our components and
  React), loaded once, lazily, then cached. One request and one function execution per choice, so
  about two a year for a regular visitor. No request on later visits.
- Trade-off: the stock size is large for a banner. It is accepted for expiry, versioning, privacy
  signals and records. If the build shows more than 80 kB, reconsider.

## Verification

| Criterion | Test                                                                                                                             |
| --------- | -------------------------------------------------------------------------------------------------------------------------------- |
| 1, 2, 10  | unit tests of the rule; browser test that the bare app has no pop-up                                                             |
| 3, 4, 6   | browser tests with made-up analytics, with two tabs and a slow load                                                              |
| 5         | browser test that records requests and storage before and after consent                                                          |
| 7, 12     | browser tests with reload, offline, later clock, changed list, blocked storage                                                   |
| 8         | browser test with each privacy signal, before and after a stored consent                                                         |
| 9         | function tests (stored once, rejected shapes, expiry); browser tests: "No" sends nothing, "Yes" offline or cut off is sent later |
| 11        | accessibility check, keyboard test and the language tests in both directions                                                     |
| 13        | unit test that every listed part has a description and only its own origins                                                      |
| 14        | browser test of the pop-up text; review of the claims against the analytics settings                                             |
