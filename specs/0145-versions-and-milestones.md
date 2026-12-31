---

issue: 145
status: approved
design: none
---

# Plan versions by meaning and place every issue by its content

## Problem

The board gives an issue a milestone by where it stands, not by what it is about, so releases look
random. No text says clearly what makes a major, minor or patch version. Patch milestones are never
opened. The release pull request opens as soon as the live tests pass, also when its milestone is
half done.

Out of scope: hotfix branches (only `dev` goes into `main`), release candidates, renaming versions
that are already out, and placing existing issues again: the owner approved a placement of all open
issues by their content on 2026-12-31, and it is applied already.

## Behaviour

Versions:

1. `x` rises for breaking changes, which are announced loudly: something breaks for users, their
   data or apps built on the template. `y` rises for improvements, step by step, also large new
   features that break nothing. `z` rises for fixed bugs and closed security gaps. Below `1.0.0` a
   breaking change raises `y`.

Milestones:

2. Every open version milestone states one goal in its description. The milestone `Später` holds
   what is not planned; it is no version and never released.
3. A new issue without a milestone is placed in the open milestone whose goal it serves, with a
   one-sentence reason as a comment. If no goal fits, the choice is unsure or the answer is
   unreadable, it goes to `Später` with the label `needs: human`.
4. A milestone that is already set is never changed by this choice.
5. A bug in a released version goes to the patch milestone; a bug in an unreleased feature goes to
   that feature's milestone. If the report does not show which, the choice counts as unsure.
6. When no reviewer is available (no key, no quota, service down), the issue stays without a
   milestone and a later run tries again.
7. After `x.y.z` is released, the milestone `x.y.(z+1)` exists, with the goal "Fixes for x.y: bugs
   and security gaps, nothing new." When a new minor version is out, open bugs of an older patch
   milestone move to the new one and the old one closes.
8. Minor and major milestones are never opened automatically: a goal is decided by a person, or by
   an agent asked by one.

Releasing:

9. The next version is the lowest open version milestone that has at least one issue. It is
   complete when it has no open issue. So a finished fix in the patch milestone is released although
   the next minor version is unfinished.
10. The release pull request opens or changes only when the next version is complete and the tip of
    `dev` is the commit that the live tests passed. It lists the open issues without a milestone, so
    that a person sees a bug that nobody placed yet.
11. The check `release ready`, required on `main`, passes only while the next version is complete
    and `tauri.conf.json` and `Cargo.toml` carry its number; otherwise it says what is missing.
12. `dev` is always safe to release: a pull request is complete in itself, and a new feature of a
    later minor version stays switched off until that version is released.

Texts:

13. `AGENTS.md` says: who opens an issue for a person picks the milestone by its goal and says why;
    keeping goals, order and `Später` tidy is part of planning; `Später` is the one milestone that
    is no release.
14. The pages Releases and Issues and milestones describe these rules, and no longer the old ones,
    in the same change as the code.

## Design

Nothing visible changes (`design: none`).

## Data

Nothing new is stored outside GitHub: milestones, one label and one comment per placed issue. The
comment starts with a hidden marker, so a later run finds it. The repository's issues and
milestones are read page by page, as the board does today.

## Algorithm

**Placing (`triage`).** One run at a time (one concurrency group). It takes the open issues without
a milestone, oldest first, at most 5 a run and 20 in 24 hours (counted by the marked comments):

1. Skip pull requests and alarms of the live tests.
2. Ask the free reviewers in their order (Groq, OpenRouter, Cloudflare) until one answers. If none
   is available, end the run; nothing is written.
3. The request holds the title, the labels, the text (if longer than 4,000 characters, its first
   3,000 and last 1,000), the released version and the open milestones with their goals. The answer
   is `{ milestone, sure, reason }`.
4. Accept only a `milestone` that is in the list. Unreadable, unsure or unknown means `Später` and
   `needs: human`.
5. Read the issue again and stop if it has a milestone by now.
6. Write or update the marked comment (reason cleaned, at most 300 characters), then set the
   milestone and label in one request. If that fails, the next run repeats both without a second
   comment.

It runs when an issue opens and on the timer of the board, which also catches issues made by
workflows and by the support portal. A person corrects a wrong choice by moving the issue.

**Upkeep (fixed rules, no AI).** Open the next patch milestone after a release, retire old patch
milestones, and give finished work that has no version the next one. Finished work that is already
in an open version stays there: work of a later minor, merged switched off, is not pulled into a
patch. The guessing of the old rules (bugs and started work to the next version, ideas to the last)
goes away.

**Release.** After green live tests, `release-pr` does nothing unless `dev` still points at the
tested commit and the next version is complete. After opening or updating the pull request it
starts `release ready` for that commit, because a pull request opened by a workflow starts no
checks. A newer commit on `dev` has no passed `release ready` until it went through the same way.
When an issue of the next version is opened, reopened or moved, the board starts the check again.

Alternatives: keyword rules cannot tell what an issue is about. A paid model costs money. An agent
on a schedule needs a running session and more quota than one short request per issue. Asking two
reviewers doubles the cost for a choice that a person can change with one click. Blocking a release
on any issue without a milestone would let a stranger block it by opening an issue.

## Abstraction

`scripts/lib/milestones.ts` keeps the pure rules, including "next version" and "complete", used by
`release-pr.ts` and by the new check. A new `scripts/lib/triage.ts` builds the request and checks
the answer, and reuses `scripts/lib/reviewers.ts` for who to ask; the one place that sends a
request moves out of `scripts/review.ts` so both use it. `board.yml` gets a job `triage`, a new
workflow runs `release ready`, and `.github/rulesets/main.json` requires it (the owner applies the
ruleset).

## Security

- Issue texts come from strangers. They are sent as data, and the only effects a model can have are
  one milestone from the list, one label and a short comment.
- The comment has no links, mentions, images or markup taken from the answer.
- The job with the keys runs only on `issues` and timer events, so with the code of `main`, and
  may write issues only. `release ready` has no keys and only reads. Keys never appear in comments or logs.
- One run at a time, 5 issues a run, 20 a day and a cut text keep a flood of issues from using up
  the free quota that the AI review needs.
- Only public issue texts leave the repository.

## Performance

One request of a few thousand tokens for each new issue, inside the free tiers. Upkeep and the
completeness check read the milestone list and need no further requests for each issue.

## Verification

| Criterion  | Test                                                                                 |
| ---------- | ------------------------------------------------------------------------------------ |
| 1, 2, 14   | review of the Releases and Issues pages                                              |
| 3, 4, 6    | unit (`triage`): placed, unsure, unreadable, unavailable, set meanwhile, both caps   |
| 3 security | unit: a hostile text and a hostile answer change nothing but the allowed three       |
| 3 retry    | unit: a failed milestone write leaves one comment after the next run                 |
| 5          | unit: the request holds the released version, the goals and both ends of a long text |
| 7, 8       | unit (`milestones`): after a patch and after a minor release                         |
| 9, 10      | unit (`release-pr`): incomplete, complete, empty patch, `dev` moved on, list         |
| 11         | unit: open issue, version differs, complete and matching                             |
| 12, 13     | review of `AGENTS.md`                                                                |

## Cost and way back

No money and no new service: the reviewers, keys and runners are in use already. To keep up: one
request text, its tests and the model names that the AI review maintains anyway. Way back: remove
the job `triage` and set milestones by hand; remove `release ready` from the ruleset of `main`; the
milestones and issues stay as they are.
