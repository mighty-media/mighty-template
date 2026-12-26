---

issue: 58
status: approved
design: none
---

# Nothing is created on main, and dev stays level with it

## Problem

A release merges `dev` into `main` with a merge commit that only `main` has, so GitHub shows `dev`
as behind after every release and someone tries to merge it back. Owners could also skip every rule
of `main`. Out of scope: who approves releases, and the release notes.

## Behaviour

1. Nothing is committed on `main` directly, not even by owners.
2. Only a pull request from `dev` whose checks passed can be merged into `main`, by an owner.
3. Right after a release, `dev` contains `main` again, without anyone doing anything.
4. When work arrived in `dev` in between, it is kept: the release is merged into `dev`.
5. Without the key nothing else breaks; the run says that `dev` stays behind.

## Design

Nothing visible in the apps changes (`design: none`).

## Algorithm

Two rule sets for `main`. `main`: deletion and force pushes refused, a pull request with a merge
commit, the checks `approval`, `ai-consensus` and `live-tests`, and no bypass. `main owners`: only
owners may update it (bypass in pull requests only). The approval count is zero: the release pull
request may be opened by the owner, who cannot approve their own, and the merge is their approval.

The workflow `sync.yml` runs after each push to `main` from main's code. It fast-forwards `dev` to
`main`, or merges `main` into `dev` when `dev` moved on, and tries again when the push loses a race.

Not chosen: releasing by moving `main` to a commit of `dev` (fast-forward). It leaves no merge
commit, but GitHub has no button for it, so a key would have to write to `main`, the thing to
prevent. Merging back by hand is what the owner wants gone.

The way back: restore the old `main` rule set, delete the workflow, the deploy key and the
environment `sync`.

## Abstraction

`scripts/lib/sync.ts` holds the steps and is tested against real temporary repositories.
`bootstrap` creates the environment, the key and the rule sets for new repositories.

## Security

The deploy key may write to the repository and skips the rules of `dev`, not those of `main`, where
no key has a bypass. It lives in the environment `sync`, which only runs on `main` can use, and the
job runs main's code, never dev's. A leaked key could put code on `dev`, where the live tests run it,
but not into production, which still needs an owner. Revoke it under Settings → Deploy keys.

## Performance

One run of about 30 seconds per release on a free runner. The push to `dev` starts the quick
checks; the slow ones are skipped, because nothing in the files changed.

## Verification

| Criterion | Test                                                                       |
| --------- | -------------------------------------------------------------------------- |
| 1, 2      | The rule files; `approval` refuses other branches (tried on the release)   |
| 3         | `sync.test.ts`: "moves dev up to the release"                              |
| 4         | `sync.test.ts`: "merges the release into dev when work arrived in between" |
| 5         | `sync.yml` warns and skips without the key (first release without it)      |
