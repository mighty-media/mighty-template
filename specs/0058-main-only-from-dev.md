---

issue: 58
status: approved
design: none
---

# Nothing is created on main, and nothing goes back from it

## Problem

Only what was tested on `dev` may reach `main`, and owners could skip every rule of `main`. A key
that brought each release back into `dev` could write there without a pull request and without
checks. Out of scope: who approves releases, and the release notes.

## Behaviour

1. Nothing is committed on `main` directly, not even by owners.
2. Only a pull request from `dev` whose checks passed can be merged into `main`, by an owner.
3. Nothing goes from `main` into `dev`: no automatic sync, and a pull request from `main` is refused.
4. Nothing is pushed to `dev` directly: no key has a bypass.
5. After a release GitHub shows `dev` as behind `main` by the merge commits. The files are the same,
   and the next release merges as usual.

## Design

Nothing visible in the apps changes (`design: none`).

## Algorithm

Two rule sets for `main`. `main`: deletion and force pushes refused, a pull request with a merge
commit, the checks `approval`, `ai-consensus` and `live-tests`, a deployment to `from-dev`, and no
bypass. `main owners`: only owners may update it (bypass in pull requests only). The approval count
is zero: the release pull request may be opened by the owner, who cannot approve their own, and the
merge is their approval. `dev` takes squashed pull requests only, and its check `gate` refuses one
whose source is `main`.

Not chosen: bringing each release back into `dev` (built first, removed again): it needs a key that
skips the rules of `dev`, for a commit without new content. Releasing by moving `main` to a commit of
`dev` (fast-forward): GitHub has no button for it, so a key would have to write to `main`.

The way back: restore the sync workflow, its deploy key and the environment `sync` from the history.

## Abstraction

The direction is a rule of the spec gate (`scripts/lib/gate.ts`), which also judges from `main` in
Verify (specs/0140). `bootstrap` creates the rule sets for new repositories.

## Security

No key can write to a protected branch. Admins can still skip the checks of `dev` on a pull request
until specs/0140 removes that bypass.

## Performance

One workflow run and one push less per release.

## Verification

| Criterion | Test                                                              |
| --------- | ----------------------------------------------------------------- |
| 1, 2      | The rule files; `approval` refuses other branches                 |
| 3         | `gate.test.ts`: "refuses main as the source, whoever opens it"    |
| 4         | `dev.json` has no deploy key among its bypass actors              |
| 5         | The next release after this one: its pull request merges as usual |
