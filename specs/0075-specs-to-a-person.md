---

issue: 75
status: approved
design: none
---

# A person merges specs

## Problem

Auto merge takes a pull request that only touches `specs/` once the checks are green. A spec with
`status: approved` is the approval that the `gate` check reads, so AI agents could approve their own
plan, even one that changes the foundation (as happened with #72). Out of scope: judging by a script
whether a spec changes the foundation.

## Behaviour

1. Auto merge leaves every pull request that adds a spec to a person.
2. It also leaves one that changes a spec which says `status: approved` afterwards, so that an
   approval cannot be rewritten.
3. An edit of a spec that stays a draft merges as before.
4. The reason names the specs.

## Design

`design: none`: nothing a user sees changes.

## Algorithm

Of the changed files, those named `specs/NNNN-name.md` count, except removed ones. A file that is
not a modification goes to a person. A modified one is read as the pull request leaves it and goes
to a person if it says `approved`. Alternatives: a label (someone has to set it, which is how #72
got through), the AI review deciding what changes the foundation (a model's judgment is no gate),
holding every change in `specs/` (also holds drafts) and holding only new approvals (an approved
spec could then be rewritten).

## Abstraction

`newOrApprovedSpecs` in `scripts/lib/automerge.ts` decides. It reads files through a function it is
given and parses them with the gate's `parseSpec`, so both agree on what approved means.

## Security

The status is read at the head commit, and the merge names that commit. A file that cannot be read
goes to a person. The rule is taken from `dev`, never from the pull request it judges.

## Performance

One more API call per modified spec of an open pull request, none for new ones.

## Verification

1 to 4: `scripts/test/automerge.test.ts`.

## Way back

Revert the pull request.
