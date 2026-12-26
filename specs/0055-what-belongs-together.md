---

issue: 55
status: approved
design: none
---

# Keep what belongs together up to date

## Problem

Docs, process descriptions and guides fall behind when what they describe changes. Nothing lists
what belongs together, and only feature pull requests are asked about docs. Out of scope: judging
by a script whether an update is good.

## Behaviour

1. `TOGETHER.md` lists what belongs together, and what is written by itself.
2. A pull request into `dev` that changes one side of a row and nothing of the other is refused by
   `gate`, with the files and what to update.
3. A line `Unchanged: name — reason` accepts that row as it is. A bare name does not.
4. Pull requests of the dependency bot are not asked.
5. A row whose paths no longer exist fails the unit tests.
6. The AI reviewers judge whether the update and the reason fit the change.

## Design

`design: none`: nothing a user sees changes.

## Algorithm

The gate reads the table from the base branch and matches the names of the changed files, old and
new ones, against its globs. Alternatives: only a rule in `AGENTS.md` (nothing checks it), only
the AI review (costs quota and may miss it), opening a follow-up issue after the merge (`dev`
would be out of date in between) and a bot that writes the missing text (needs a paid model and
push rights).

## Abstraction

`scripts/lib/together.ts` parses and compares; the gate calls it. A new pair is one more row.

## Security

The table of the base branch counts, so a pull request cannot drop its own row. Only a person
merges changes to it. Descriptions are matched as text and never run.

## Performance

No further API call but reading one file, inside the gate that runs anyway.

## Verification

1, 5: `scripts/test/together.test.ts`. 2, 3: `scripts/test/together.test.ts`. 4:
`scripts/test/gate.test.ts`. 6: the review rules.

## Way back

Revert the pull request and delete `TOGETHER.md`; the gate asks about features only, as before.
