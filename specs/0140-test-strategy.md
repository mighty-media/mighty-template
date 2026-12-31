---

issue: 140
status: approved
design: none
---

# Test more, and test each commit only once

## Problem

A release is slower than it needs to be, and some risks are not tested at all.

- The release pull request (`dev` into `main`) repeats on the same commit what already ran on
  `dev`: the checks, every app build and the live tests. On 2026-12-31 that took 19 minutes, and
  each merge into `dev` while it was open started it again.
- Algorithms (history, sync, checks of input) are tested with chosen examples only.
- Nothing attacks the running system, and nothing checks that a test fails when the code is wrong.
- A pull request is judged by its own copy of the workflows, so it can skip or empty the checks
  that judge it. Every check reports as GitHub Actions, so any workflow of a branch can also write
  a passing result under a required name, or merge with its own token. That a person merges changes
  under `.github/` is a rule of our scripts only: the rules of `dev` ask for no approval.
- `CI` on a push to `dev` compares with the push before. A part that failed in one push is skipped
  by the next one that does not touch it. Today the release pull request hides this, because it
  runs everything again.

Out of scope: the coverage of the Rust function and the code rules (specs/0136), a paid service or
penetration test, and load tests, which need a real server first.

## Behaviour

0. **Same tests for every change.** Every pull request into `dev` passes the same checks, defined
   by the released workflows on `main`, also when it changes workflow files. A branch cannot write
   their result. Nothing merges past them: no approval, no label and no admin bypass replaces a
   check.
1. **One proof per commit.** A commit is tested on `dev`. The release pull request runs no test
   again that passed on the same commit. It checks the proof: the branch is `dev`, and the checks,
   the live tests and the AI review of exactly this commit passed.
2. **Nothing slips through.** On `dev`, `CI` covers every change since the last earlier commit that
   passed it. The live tests keep their own starting point of the same kind. A commit on which a
   `CI` check failed is never a starting point for `CI`, one with a failed live test never for the
   live tests, and a release needs both green.
3. **A release is still tested as a file.** `release.yml` builds, installs and starts every file
   and image before the release becomes public, as today.
4. **Levels.** A behaviour is tested at the lowest level that can show it:

   | What                                   | Test                                     | When         |
   | -------------------------------------- | ---------------------------------------- | ------------ |
   | A rule or calculation                  | unit test                                | every PR     |
   | An algorithm with many possible inputs | property test                            | every PR     |
   | Database, function, permissions        | integration test against a real database | every PR     |
   | A journey of a user                    | one browser test per journey             | every PR     |
   | The running system and the apps        | live test                                | after merge  |
   | Attacks on the running system          | baseline scan, later the full scan       | merge, night |
   | Whether the tests notice mistakes      | mutation test                            | night        |

5. **Correct algorithms.** A spec names what must always hold (the invariants). Property tests
   check them with generated inputs: two devices end up equal in any order of sync, repetition and
   lost answers, a push twice changes nothing, the winner of a conflict does not depend on the
   order, and no input makes a parser of untrusted text fail otherwise than with its error. Where
   all cases are few, a test tries all of them. A faster algorithm is compared with a simple one.
   A failure found this way becomes a normal test.
6. **Abuse.** Every route of the function and every permission has a test that asks without a
   user, as another user, with too much and with broken input.
7. **Scans** run only against the throwaway stack that a job starts, never against production, a
   deployed site or real data.
8. **Speed.** The checks of an ordinary pull request take at most 5 minutes, those after a merge
   at most 20. A pull request that changes how apps are built or tested also tries that, as today.
   Anything else slower runs at night and does not hold up a merge.
9. **Night.** A nightly run looks at the newest commit of `dev`. Every night it checks the
   dependencies for new advisories and scans the stack completely. When `dev` changed since the
   last nightly run, it also builds and tests all app files, lets the property tests run longer and
   runs the mutation tests. A failed build or scan opens the same urgent issue as a failed live
   test. Mutation results are a report only.

## Design

Nothing visible changes in an app. A new docs page, **How we test**, holds the table and the rules
of how to apply them. `AGENTS.md` states them in a few lines and links to it.

## Data

The apps store and search nothing new, and nothing new about people is collected. The pipeline
decides from what GitHub already holds: commit statuses, deployments, the files of a pull request
and the artifacts of a run, which last as long as their workflow says. Coverage reports also go to
Codecov, as before. Each lookup reads a bounded list page by page, and the one that step 1 adds
stops at the first deployed ancestor. Tests use made-up data.

## Algorithm

Four pull requests, in this order:

0. **Checks a change cannot touch.**
   - The workflow `Verify` runs from `main` (`workflow_run`, like the AI review) for every pull
     request into `dev`. It runs what `CI` and `gate` run today on the code of the pull request,
     with a read-only token and no secrets. The workflows, and the scripts that decide what runs and
     whether a spec allows it, come from `main`. Check settings and the other scripts are tested as
     the pull request has them, or a change that needs a new setting could never merge; a person
     approves such a change. `CI` of the branch keeps running until the rules ask for the results of
     `Verify`, and after that only when the pull request changes `.github/`.
   - A separate job, which runs no code of the pull request, writes the results as the GitHub App
     of this repository. It also writes `ai-consensus`, `merge-rules` and `live-tests`. The App's
     key lives in the environment `proof`, which only `main` can use.
   - Rules of `dev`: the required checks are `approval`, `gate`, `ai-consensus` and `merge-rules`,
     accepted only from that App; the branch must be up to date with `dev`; the admin bypass goes.
     On `main`, `ai-consensus` and `live-tests` are accepted only from the App.
   - No job that holds a key or builds a release restores a cache, because code of a pull request
     that runs from `main` could fill it.
1. **Proof once.** `CI` on `dev` compares with the newest ancestor of its commit that was ever
   deployed successfully to `from-dev`, never with a later commit whose run finished first. That
   deployment waits for the job `approval`, so it means "every `CI` check of this commit passed".
   On a pull request from `dev` into `main`, `CI` runs only `approval`, and `Live tests` and
   `App builds` do not run. The required checks of `main` stay: `approval`, `live-tests`,
   `ai-consensus` and the deployment `from-dev`. These four changes belong in one pull request:
   without the first two, leaving out the repeated run would remove a safeguard.
2. **Algorithms and abuse.** Property tests with `fast-check` in `packages/core` and
   `packages/data` and with `proptest` in the function, abuse tests of the routes, the docs page
   and the lines in `AGENTS.md`.
3. **Night.** A scheduled workflow for behaviour 9, which checks out `dev` because schedules run
   from the default branch, and the ZAP baseline scan in the live web job, left out on pull
   requests.
   Mutation tests use `cargo-mutants` for the function and Stryker with its command runner for
   `packages/core`.

Not chosen:

- **GitHub's required workflows:** made for this, but set for an organisation on a paid plan.
- **Only a person merges workflow changes:** the change would still not be tested like the others,
  and without a GitHub App even that rule cannot be enforced.
- **`pull_request_target`:** GitHub blocks it in public repositories by default.
- **Test again on `main`:** the same commit gives the same result and costs the time. What changes
  with time, such as a new security advisory, is found by the nightly run.
- **Every test on every pull request:** slower merges without finding more.
- **A required coverage or mutation score for everything:** a number is easy to satisfy with weak
  tests. The 90 percent of `AGENTS.md` stays.
- **Formal proofs** (Kani, TLA+): worth it only when a feature needs them, then in its spec.

## Abstraction

No new package or folder. One new GitHub App, private to the organisation, free, with only the
rights to write statuses and checks. Its upkeep is one key to replace now and then. A copy of the
template needs its own App; the docs give the clicks, and `bootstrap` sets the rules that name it. Tests live where they are today. `scripts/lib/scope.ts` keeps deciding
what runs and learns one more starting point. New tools, all free: `fast-check` (MIT), `proptest`
(MIT or Apache-2.0), `cargo-mutants` (MIT), Stryker (Apache-2.0) and the ZAP container
(Apache-2.0), each pinned.

| Tool          | Instead of                                                            | Upkeep and cost                                 |
| ------------- | --------------------------------------------------------------------- | ----------------------------------------------- |
| fast-check    | own random loops: no shrinking to the smallest case                   | a development library to update                 |
| proptest      | quickcheck: less control over the generated inputs                    | a development crate to update                   |
| cargo-mutants | no mutation test of the function                                      | night minutes, a report to read                 |
| Stryker       | no mutation test of `core`                                            | the slowest of the five, at night               |
| ZAP           | Nuclei: looks for known holes, explores an app less; Burp costs money | a container to update, false alarms to sort out |

All run only in CI, so none reaches a released app or costs money in a public repository.

## Security

A branch can neither change the checks that judge it nor write their result: they are defined on
`main`, and only a job on `main` can use the App's key. Code of a pull request runs with a
read-only token. What stays open:

- The tests are part of the change. A pull request can weaken or delete one, or write code that
  fools a test run. Against that stand the coverage limit and the rule that a person approves
  changed tests and check settings, which `merge-rules` now enforces.
- Whoever acts with the owner's account can change the rules or set the approval label. Agents
  that work under that account can too, until they get an identity of their own.
- A new or changed check judges other pull requests only after it is released to `main`.
- Until step 0 is in place, everything under Problem is still possible.

A scan sends hostile requests, therefore only to a stack that lives for one job and holds made-up
data. The nightly run runs the code of `dev` without secrets; only a separate job writes issues.
Automatic scans do not replace a penetration test by a person; the owner decides about one before
the first app with real users.

## Performance

No cost while an app runs. Checks of a pull request run once, from `main`; only one that changes
workflows runs them twice. Builds without a cache make a release some minutes slower. The release
pull request waits about a minute instead of about 19.
Property tests add seconds to a pull request, the baseline scan a few minutes after a merge. The
nightly run uses free runners of a public repository; a private copy pays for its minutes and can
turn the schedule off.

## Verification

| Criterion | Test                                                                       |
| --------- | -------------------------------------------------------------------------- |
| 0         | A trial pull request whose `ci.yml` passes without testing stays blocked   |
| 1         | The next release pull request: only `approval` and the AI review run       |
| 2         | `scope.test.ts`: compares with the last proof; `approval` gates the deploy |
| 3         | `release.yml` still builds and tests every file                            |
| 4, 8      | Review of the docs page; run times of the workflows                        |
| 5, 6      | The new tests; each invariant is named in its test                         |
| 7         | The workflow only addresses `localhost`                                    |
| 9         | One run started by hand                                                    |

## Way back

Revert the pull requests, take the App out of the rule sets and delete it; `main` is then tested
again as before. No data and no released app depends on any of this.
