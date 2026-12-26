---

issue: 46
status: approved
design: none
---

# Slow checks only when their part changed

## Problem

A pull request takes 4 to 5 minutes and the live tests after a merge take 11 to 19, mostly for the
native apps, even when nothing they test changed. The AI reviewers also blocked for things they
cannot check in the diff. Out of scope: making the slow jobs themselves faster.

## Behaviour

1. Lint, types, unit and browser tests, the function tests, secrets, licences and static analysis
   run for every change.
2. Containers, live web, the Rust shell and the live tests of desktop, Android and iOS run only when
   a changed file reaches them; a path that nobody named reaches all.
3. While the version of the app has no release yet, everything runs.
4. A skipped check never blocks; a failed or missing decision does.
5. Live tests compare with the last commit whose live tests passed, so a failure stays covered.
6. The AI review blocks only what it can verify in the diff. Requests for changes by bots do not
   hold back the automatic merge.

## Design

`design: none`: nothing a user sees changes.

## Algorithm

A first job asks `scripts/lib/scope.ts`: unreleased version means everything. Otherwise the changed
files (of the pull request, since the commit before, or since the last green live tests) are matched
against what each part cannot see. Too many files to list (300) or no earlier green run means
everything. Alternatives: GitHub path filters (cannot express "unknown runs all", nor compare with
the last green run, and leave required checks pending) and running everything only at night (a
failure would reach `dev` unnoticed for a day).

## Abstraction

One pure function decides from file names; the workflows only read its four answers. A new part
is one more field and its list.

## Security

The jobs read with the workflow's own token. A pull request could change the rules to skip checks;
so could it change the workflows, and both folders only a person merges.

## Performance

One job of well under a minute and a few API calls (up to 50 for the last green run) in exchange
for up to 15 minutes of native runs per merge.

## Verification

1, 4: the workflows. 2, 3, 5: `scripts/test/scope.test.ts`. 6: `scripts/test/review.test.ts` and
`scripts/test/automerge.test.ts`.

## Way back

Revert the pull request; every job runs on every change again.
