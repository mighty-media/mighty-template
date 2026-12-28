---

issue: 94
status: approved
design: none
---

# Merge into dev through a queue, with a person's approval where it counts

## Problem

Checks run against the `dev` of the last push. In the last 29 merges into `dev`, 10 were behind it
at the time of the merge, so that combination was first tested afterwards, by the live tests, when
`dev` may already be red. The auto merge merges one pull request per run. A pull request that needs
a person has to be merged by hand, after waiting for its checks, and so does every update of
Dependabot.

Out of scope: `main`. Releases stay as they are and only an owner merges them.

## Behaviour

1. A pull request into `dev` may merge when `approval`, `gate` and `ai-consensus` pass, it is no
   draft, has no `hold` label, nobody asks for changes, and the last finished live test of `dev`
   did not fail (or it is a `fix:`, a `revert:` or a revert of GitHub).
2. Pull requests of agents merge without a person when they leave the foundation alone, as today.
   Minor and patch updates of Dependabot do too.
3. Everything else waits for a person, who adds the label `merge: approved` after reading it. Only
   the label of an admin or maintainer counts. A push by anyone but the queue takes it away.
4. With the queue (`MERGE_QUEUE=mergify`), a pull request behind `dev` is brought up to date and
   checked again before it is squashed; one that is up to date merges at once. Fixes and reverts go
   first. Commits stay titled `title (#number)`.
5. An update that only brings in `dev` keeps the AI verdict when the reviewers would be asked the
   same, so it costs no quota and cannot turn a pass into a block.
6. Mergify never merges into `main`.
7. Without the queue, as in a new app made from the template, the pipeline merges by itself as
   before, one pull request per run.
8. `AUTO_MERGE=off` stops every merge nobody approved, from the next run of Auto merge on (start it
   by hand to apply it now). The pause button of Mergify stops the queue at once, for example while
   an owner reads a release.
9. Every merge starts CI and the live tests.
10. When Mergify is down, nothing is lost: pull requests wait, and a person can update and merge
    them.

## Design

Nothing visible in the apps changes (`design: none`).

## Algorithm

1. `scripts/auto-merge.ts` judges every open pull request into `dev` by the rules of
   `scripts/lib/automerge.ts`, after every check, on the approval and hold labels, and hourly.
2. Without the queue it squashes the first one that may merge and starts CI and the live tests. A
   merge that GitHub refuses, such as a workflow change, which the workflow token may not merge,
   is reported and the next one is tried.
3. With the queue it writes the commit status `merge-rules` instead: `success`, or `pending` with
   the first reason. A status belongs to one commit, so a push clears it.
4. Mergify (`.github/mergify.yml`) queues a commit with that status and the required checks of the
   rules of `dev`. It takes one at a time on the pull request itself (`max_parallel_checks: 1`),
   merges `dev` into the branch if needed, waits for the checks and squashes. A check that never
   reports drops the pull request after 90 minutes.
5. An approval is the newest `merge: approved` label, when a person with the role admin or
   maintainer added it, the head is on the branch and every push after the label came from
   `mergify[bot]` (GitHub's own record of pushes).
6. The AI review keeps a verdict when the head is a merge commit, has no verdict yet, targets `dev`,
   and its first parent has a pass, written by GitHub Actions, with the same fingerprint. The
   fingerprint covers the rules, title, description and diff, without the line numbers and blob ids
   that a change of `dev` alone moves.
7. A major update is a changed first version number, or a changed second one below 1.0.

Alternatives:

- **The merge queue of GitHub.** Free and no third party, but it tests on queue branches, so CI,
  gate and AI review would have to learn `merge_group`, and it has no priorities.
- **"Require branches to be up to date".** No new service, but somebody presses update on every
  waiting pull request.
- **Only `main`, released by tags.** `dev` already is the trunk here (short branches, merged within
  hours) and `main` marks releases. Changing that would rebuild releases, live tests and sync for
  no gain.
- **Batches.** Fewer CI runs, but they need draft pull requests that `gate` and the AI review cannot
  judge. Later, if the queue gets long.
- **Not used from Mergify:** Workflow Automation and CI Insights (being removed), Test Engine (it
  quarantines failing tests, which our rules forbid) and stacks (forbidden here).

The way back: remove the variable `MERGE_QUEUE`, and the pipeline merges again; uninstall the app
and remove `.github/mergify.yml`.

## Abstraction

The rules stay pure and tested: `refusals`, `approver` and `queueStatus` in
`scripts/lib/automerge.ts`, `majorUpdates` in `scripts/lib/dependencies.ts`, `fingerprint` and
`keptVerdict` in `scripts/lib/review.ts`. Mergify only orders, updates and merges, so another queue
could replace it. New: `.github/mergify.yml` and the label `merge: approved`. Changed:
`auto-merge.yml`, `auto-merge.ts`, `review.ts`, the rules of `main` and `dev`, `AGENTS.md`,
`CONTRIBUTING.md`, `SETUP.md`, `TOGETHER.md` and the docs.

## Security

- Mergify is a third party whose GitHub app may write contents, pull requests, issues and workflows,
  and reads organisation members. It gets this repository only.
- It reads its config from `main`, so a pull request cannot change how it is merged.
- It gets no bypass of any rule. Only an admin can merge into `main`, so even a compromised Mergify
  cannot reach production. On `dev` the required checks bind it too.
- New with this change: the branch rules accept `ai-consensus` and `live-tests` only from GitHub
  Actions, so no other app or token can fake them. Who may push can still write a workflow that
  does, as before.
- Who may push, Mergify included, can read organisation secrets with a workflow on a branch. The
  reviewer keys are safer in the environment `ai`, which only `main` can use; the owner decides.
- Agents work with the owner's account and could set the approval label; `AGENTS.md` forbids it.
  Enforcing it needs a separate account for agents.
- Verdicts are only kept from GitHub Actions itself, so a status set by hand is never passed on.
- Version updates of Dependabot keep their two weeks of cooldown; security updates come at once.
  Reviewers see the changed manifests, not the lockfiles, and CI scans every update for known
  vulnerabilities and licences.

## Performance

The Open Source plan costs nothing and has no seat limit. A pull request that is up to date costs
what it costs today. One that is behind costs one more CI run (median 4 minutes) and usually no
review. A queue that takes one at a time merges about ten an hour, well above the rate here. Every
label that matters starts one short run.

## Verification

| Criterion | Test                                                                                   |
| --------- | -------------------------------------------------------------------------------------- |
| 1, 2, 8   | `automerge.test.ts`: every reason, Dependabot, switched off                            |
| 3         | `automerge.test.ts`: who approves, and what takes the approval away                    |
| 4         | `automerge.test.ts`: the status; a pilot with two pull requests, one of them behind    |
| 5         | `review.test.ts`: kept for a mere update, not for a changed diff, rules or other state |
| 2, 7      | `dependencies.test.ts`: major updates                                                  |
| 6, 9, 10  | pilot: a release, the runs after the first queued merge, and the way back              |
