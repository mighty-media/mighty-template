---

issue: 47
status: approved
design: none
---

# Release notes people enjoy, published in the changelog

## Problem

Release notes are a bare list of issue titles, and users of the app do not learn what a release
brought: the changelog in the portal only gets a draft that somebody has to polish and publish, and
the published text then replaces the notes on GitHub. Out of scope: a changelog on the website.

## Behaviour

1. The notes on GitHub open with a line that celebrates the version, then the story (the milestone's
   description, up to a line `---`), then **New and better**, **Fixed** and **Documentation** with
   issue numbers, a way to run the release, the changes since the release before and where to give
   feedback.
2. Internal, security and test-failure issues and dropped ideas never appear.
3. A release with nothing public to tell says that it brings small improvements and fixes. GitHub
   never writes the notes, because its list of pull requests would show hidden work.
4. The release pull request shows the notes that merging would publish, or says that the version is
   already released.
5. With Quackback configured, every release appears once in its changelog: story, new and fixed,
   without emojis and issue numbers, linked to the posts of its issues. The portal is the only
   changelog; the website links to it. Entries are never written over.
6. Releases older than a week are added without telling subscribers.

## Design

`design: none`: nothing in the app changes. The notes are Markdown on GitHub and in the portal.

## Algorithm

At release time: find the milestone named like the version, its closed issues and the latest
release, then build the notes. The part for users stands between two hidden markers. The sync takes
that part of every release without a `changelog` marker, removes emojis and issue numbers,
publishes it with the release's date and writes the marker. A run that broke off finds its entry by
title and date, so that a person's entry or draft of the same name is left alone. The ten newest
releases are looked at, so a portal connected late starts with those. Alternatives: texts written
by an AI at release time (costs quota, not reproducible, lets issue text steer published words) and
a draft that a person publishes (the step the owner wants gone). Cost: none beyond the calls the
release and the sync already make. Way back: revert the pull request; published entries stay and
can be edited or deleted in Quackback.

## Abstraction

`scripts/lib/release.ts` builds the notes and marks the part for users; `changelog.ts` turns that
part into the entry through the Quackback client of `roadmap.ts`; `release-pr.ts` reuses the same
function for the preview. No template engine and no settings.

## Security

The story and the titles can only be changed by people with rights on the repository; comments are
removed and mentions defused. Merging into `main` stays the step a person takes, and the release
pull request shows the text before it goes out. Nothing personal is read or published.

## Performance

One request more at release time (the latest release) and in the release pull request (the
milestone's issues). The sync asks the portal for its entries only when a release is not marked.

## Verification

1–3: `scripts/test/release.test.ts`. 4: `scripts/test/live.test.ts`. 5–6:
`scripts/test/changelog.test.ts`.
