---

issue: 130
status: approved
design: pending
---

# Consent before anything optional runs, with c15t

## Problem

An app made from this template will add optional parts that store or read data on the visitor's
device: analytics, a support widget, embedded videos, advertising. In the EU that needs consent
first (§ 25 TDDDG, GDPR), and withdrawing it must be as easy as giving it. The template can
neither ask nor remember nor hold a part back.

Out of scope: the other legal duties (imprint, terms, accessibility), consent records on a server,
IAB TCF and Google Consent Mode, and building the analytics or support integrations themselves.

## Behaviour

1. Optional parts belong to a category: `functionality` (support widget), `measurement`
   (analytics), `experience` (embedded media) or `marketing`. What the app needs to work, such as
   the chosen language and theme, is `necessary` and is never asked for.
2. A category exists only if the app has a part in it. Without any optional part there is no
   banner, no settings link and c15t is not loaded. The bare template is such an app.
3. Otherwise a first visit shows a banner with "Accept all", "Reject all" and "Settings". Accepting
   and rejecting look equally important. The page stays usable and no category is preselected.
4. Nothing of an optional category is loaded, requested or stored before consent to it.
5. The footer of the website and the settings screen of the app open the settings dialog at any
   time. Withdrawing consent stops the part and takes effect without another step.
6. The choice is kept on the device and survives a restart, also without network. After 12 months,
   or when a new category appears, the banner asks again.
7. A browser that sends Global Privacy Control counts as a refusal of `measurement` and
   `marketing`.
8. Banner and dialog come in every language of the app, including right-to-left ones, follow the
   theme (light and dark), and work with keyboard and screen reader.
9. If stored choices cannot be read (blocked storage), everything optional stays off and the app
   works as before.

## Design

To be drawn in OpenPencil after these criteria: banner and settings dialog, desktop and phone,
light and dark, one right-to-left view, and the two places that reopen the dialog. Built from the
design system's button, dialog and switch.

## Algorithm

1. The app lists its optional parts in one place: category, and how to start and stop it. Parts
   that depend on a setting (`ANALYTICS_URL`, `FEEDBACK_URL`) are listed only when it is set.
2. If the list is empty, stop.
3. Else load c15t lazily, after the page is usable, with its `local()` mode and one opt-in rule
   for every visitor. There is no location lookup and no request to anybody.
4. Start a part when its category is granted, stop it when withdrawn. Clear what it stored where
   the part can name it; reload the page only if a script cannot be stopped otherwise.

Alternatives for where the choice is recorded:

| Option                                | For                                         | Against                                                                                                     |
| ------------------------------------- | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| **`local()`: on the device (chosen)** | no new service, no request, works offline   | no proof of consent on the server, which GDPR Article 7(1) asks for; c15t advises against it for production |
| Own record through the Rust function  | proof in our PostgreSQL, no new service     | an endpoint that anonymous visitors write to, a table, retention rules; more to build and to protect        |
| Self-hosted `@c15t/backend`           | proof, c15t's own policies and audit fields | another service and database to run, update and back up                                                     |
| Hosted by c15t's company              | least work                                  | visitor data goes to a third party from the UI, which the rules forbid                                      |

An app that relies on consent for analytics or advertising in production should move to one of
the two recording options. c15t takes another mode without changes to banner or parts.

Alternatives to c15t: `vanilla-cookieconsent` and Klaro are smaller but not made for React, so
their look and accessibility would be kept apart from the design system. A banner of our own
means keeping expiry, versioning and privacy signals correct ourselves.

**Cost of keeping it:** one library to update. **Way back:** parts only know the small consent
interface below, so removing c15t changes one folder; stored choices are then asked again.

## Abstraction

- `packages/core`: the categories and the pure rule which categories an app has.
- `packages/ui`: the only place that imports c15t. Exports a provider, `useConsent(category)` and a
  function that opens the settings. Banner and dialog use `@repo/ui` components over c15t's
  headless hooks, with texts from `messages/`.
- New library: `@c15t/react` (Apache 2.0, compatible with EUPL 1.2), pinned to 3.3.0, or a later
  version once it is 14 days old. No new package and no new service.
- Not generalised: no regional rules, no vendor list, no second consent library behind an
  interface.

## Security

- The stored choice is untrusted input. Anything unreadable counts as refused.
- A script of a part is loaded only from its configured origin, which the content security policy
  already limits. No inline script from configuration.
- The stored choice holds no personal data beyond a random id and times. It is not sent anywhere.
- Before merging, a browser test proves that c15t itself sends no request.

## Performance

- Without optional parts: no bytes, no work.
- With them: about 70 kB gzipped of JavaScript (measured with 3.3.0, without our components and
  React), loaded once, lazily, then cached. No request, no function execution.
- Trade-off: the stock size is large for a banner. It is accepted for expiry, versioning, privacy
  signals and a later record of consent. If the build shows more than 80 kB, reconsider.

## Verification

| Criterion | Test                                                                           |
| --------- | ------------------------------------------------------------------------------ |
| 1, 2      | unit tests of the category rule; browser test that the bare app has no banner  |
| 3, 5      | browser tests with a made-up optional part in test builds                      |
| 4         | browser test that records requests and storage before and after consent        |
| 6, 9      | browser tests with reload, offline, later clock, changed list, blocked storage |
| 7         | browser test with the privacy signal set                                       |
| 8         | accessibility check, keyboard test and the language tests in both directions   |
