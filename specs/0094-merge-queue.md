---

issue: 94
status: draft
design: none
---

# Merge into dev through a Mergify queue

## Problem

Checks run against the `dev` of the last push. In the last 29 merges into `dev`, 10 were behind it
at the time of the merge, so that combination was first tested afterwards, by the live tests, when
`dev` may already be red. The auto merge merges one pull request per run, and starts CI and the
live tests by hand because merges with the workflow token start nothing.

Out of scope: `main`. Releases stay as they are and only an owner merges them.

## Behaviour

1. A pull request into `dev` that is behind `dev` is brought up to date and passes `approval`,
   `gate` and `ai-consensus` again before it is merged. One that is up to date merges at once.
2. A pull request of an agent enters the queue by itself when today's rules of the auto merge are
   met. A protected change, a new library, a new or approved spec, a draft or a hold label keeps it
   out, as today.
3. A push takes that permission away until the rules are checked again.
4. A person queues any other pull request into `dev` with the label `queue`, which only people
   with access to the repository can set.
5. `fix:` and `revert:` go first. While `dev` fails its live tests, only they enter the queue, and
   a pull request that entered earlier leaves it.
6. Merges stay squash commits titled `title (#number)`, so release notes do not change.
7. Every merge starts CI and the live tests by itself.
8. A pull request that conflicts or fails in the queue leaves it with the reason.
9. Mergify never merges into `main`.
10. An update that only brings in `dev` and leaves the diff of the pull request unchanged keeps the
    verdicts of the AI reviewers, so it costs no quota.
11. When Mergify is down, nothing is lost: pull requests wait, and a person can merge them.

## Design

Nothing visible in the apps changes (`design: none`).

## Algorithm

1. `scripts/auto-merge.ts` judges as today, but no longer merges. It writes the commit status
   `merge-rules` (success, or failure with the first reason) on the head commit. A status belongs
   to one commit, so a push clears it without anyone having to.
2. Mergify queues a pull request with that status. It takes one at a time, updates its branch with
   `dev` if needed, waits for the checks and squashes it.
3. The queue is serial and tests in place (`batch_size: 1`, `max_parallel_checks: 1`), so no draft
   pull requests or queue branches appear and the workflows see ordinary pull requests.

A sketch of `.github/mergify.yml`, to be checked with the config editor of Mergify:

```yaml
merge_queue:
  max_parallel_checks: 1
queue_rules:
  - name: dev
    batch_size: 1
    merge_method: squash
    update_method: merge
    queue_conditions:
      - base = dev
      - "-draft"
      - label != hold
      - or:
          - check-success = merge-rules
          - label = queue
    merge_conditions:
      - check-success = approval
      - check-success = gate
      - check-success = ai-consensus
merge_protections_settings:
  auto_merge_conditions:
    - base = dev
    - or:
        - check-success = merge-rules
        - label = queue
```

Priorities and the commit title are set in the same file.

Alternatives:

- **The merge queue of GitHub.** Free for public repositories of an organisation and no third
  party. It tests on queue branches, so CI, gate and AI review would have to learn the
  `merge_group` event, and it has no priorities. It is the simplest way to criterion 1.
- **"Require branches to be up to date".** No new service, but somebody has to press update on
  every waiting pull request.
- **Batches.** Several pull requests tested together save CI runs, but need draft pull requests
  that `gate` and the AI review cannot judge. Later, if the queue gets long.
- **Not used from Mergify:** Workflow Automation and CI Insights (both being removed), Test Engine
  (it quarantines failing tests, which our rules forbid) and stacks (forbidden here).

The way back: remove `.github/mergify.yml`, uninstall the app and let `auto-merge.ts` merge again.

## Abstraction

The rules stay in `scripts/lib/automerge.ts`, tested and independent of who merges. Mergify only
orders, updates and merges. Changed: `scripts/auto-merge.ts`, `scripts/lib/review.ts` and
`scripts/review.ts` (criterion 10), `.github/mergify.yml` (new), the auto merge workflow,
`CONTRIBUTING.md`, the docs, `SETUP.md` (new apps install Mergify themselves) and `TOGETHER.md`.
`.github/mergify.yml` falls under the protected `.github/`.

## Security

- Mergify is a third party whose GitHub app may write contents, pull requests, issues and
  workflows, and reads organisation members. It gets this repository only.
- It reads its config from the default branch, `main`, so a pull request cannot change its own
  rules, and a change to them acts after the next release.
- No bypass on `main`: its rules and the owners-only rule keep Mergify out. For `dev`, Mergify
  asks for an `exempt` bypass; start without one and add it only if the pilot shows that the queue
  cannot work otherwise, because it would let the app skip every check.
- `merge-rules` can be written by whoever may write commit statuses, the same trust as
  `ai-consensus` today. The required checks still have to pass.
- Verdicts are kept only when the diff against `dev` is the same, byte for byte, and never for
  `main`.
- No user data reaches Mergify. It sees what is public anyway.

## Performance

The Open Source plan costs nothing and has no seat limit; it keeps data for 7 days. A pull request
that is up to date costs what it costs today. One that is behind costs one more CI run (median 4
minutes, at most about 8) and, with criterion 10, no further review. A serial queue merges about ten
an hour, well above the rate here.

## Verification

| Criterion | Test                                                                         |
| --------- | ---------------------------------------------------------------------------- |
| 2, 3, 5   | `automerge.test.ts`: the status written for each reason                      |
| 10        | `review.test.ts`: verdicts kept for an unchanged diff, not for a changed one |
| 6         | pilot: title of the first squash commit                                      |
| 1, 4, 7–9 | pilot: two pull requests at once, one behind, one command, one conflict      |
| 11        | way back written in the docs                                                 |

## Open for the owner

- Mergify, or the merge queue of GitHub without a third party?
- Should minor and patch updates of Dependabot enter the queue by themselves?
- Should the queue pause while a release pull request is being reviewed, so that it stops growing?
