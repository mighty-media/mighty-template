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
2. It also leaves one that approves a spec, or changes, removes or renames an approved one, so that
   an approval can be neither given, rewritten nor dropped without a person.
3. An edit or removal of a draft merges as before.
4. The reason names the specs.

## Design

`design: none`: nothing a user sees changes.

## Algorithm

Of the changed files, those whose name or former name is `specs/NNNN-name.md` count. Only a spec
that is a draft on the base branch before the change, and still a draft or removed after it, is
left to the agents. So new and renamed specs go to a person, and so does a file that cannot be
read. The base branch is read as it is now, not as the pull request last saw it, because a spec may
have been approved since. Alternatives: a label (someone has to set it, which is how #72 got
through), the AI review deciding what changes the foundation (a model's judgment is no gate),
holding every change in `specs/` (also holds drafts) and looking only at the status after the
change (an approved spec could then be withdrawn).

## Abstraction

`newOrApprovedSpecs` in `scripts/lib/automerge.ts` decides. It reads files through two functions it
is given and parses them with the gate's `parseSpec`, so both agree on what approved means.

## Security

The status after the change is read at the head commit, which the merge names. A file that cannot
be read goes to a person. The rule is taken from `dev`, never from the pull request it judges.

## Performance

At most two more API calls per changed spec of an open pull request.

## Verification

1 to 4: `scripts/test/automerge.test.ts`.

## Way back

Revert the pull request.
