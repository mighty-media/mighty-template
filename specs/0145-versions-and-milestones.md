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

Out of scope: hotfix branches (only `dev` goes into `main`), release candidates, and renaming
versions that are already out.

## Behaviour

Versions, written on the Releases page:

1. `x` rises for breaking changes, which are announced loudly: something breaks for users, their
   data or apps built on the template. `y` rises for improvements, step by step, also large new
   features that break nothing. `z` rises for fixed bugs and closed security gaps. Below `1.0.0` a
   breaking change raises `y`.

Milestones:

2. Every open version milestone states one goal in its description. The milestone `Später` holds
   what is not planned; it is no version.
3. A new issue without a milestone is placed in the open milestone whose goal it serves, with a
   one-sentence reason as a comment. If no goal fits or the choice is unsure, it goes to `Später`
   with the label `needs: human`.
4. A milestone that is already set is never changed by this choice.
5. A bug in a released version goes to the patch milestone; a bug in an unreleased feature goes to
   that feature's milestone.
6. When the reviewers cannot answer (no key, no quota, unreadable answer), the issue stays without
   a milestone and the next run tries again.
7. After `x.y.z` is released, the milestone `x.y.(z+1)` exists. When a new minor version is out,
   open bugs of an older patch milestone move to the new one and the old one closes.
8. Minor and major milestones are never opened automatically: a goal is decided by a person, or by
   an agent asked by one.

Releasing:

9. The release pull request opens only when the next version is complete: the lowest open version
   milestone that has at least one issue has no open issue left, and the live tests passed.
10. While `tauri.conf.json` and `Cargo.toml` do not carry that version, the `gate` check of the
    release pull request fails and says which number to set on `dev`.
11. `dev` can be released at any time: a pull request is complete in itself, and a new feature of a
    later minor version stays switched off until that version is released.

Agents:

12. `AGENTS.md` says: who opens an issue for a person picks the milestone by its goal and says why;
    keeping goals, order and `Später` tidy is part of planning.

## Design

Nothing visible changes (`design: none`).

## Algorithm

**Placing (`triage`).** For each open issue without a milestone, oldest first, at most 5 a run:

1. Skip pull requests and alarms of the live tests.
2. Ask the free reviewers in their order (Groq, OpenRouter, Cloudflare) until one gives a readable
   answer. The request holds the title, the labels, the first 4,000 characters of the text and the
   open milestones with their goals. The answer is `{ milestone, sure, reason }`.
3. Accept only a `milestone` that is in the list. Unsure or unknown means `Später`.
4. Set the milestone and write the reason, cleaned and cut to 300 characters.

It runs when an issue opens and on the timer of the board, which also catches issues made by
workflows and by the support portal. A person corrects a wrong choice by moving the issue.

**Upkeep (fixed rules, no AI).** Open the next patch milestone after a release, retire old patch
milestones, and give finished work that has no version the next one. Finished work that is already
in an open version stays there: work of a later minor, merged switched off, is not pulled into a
patch. The guessing of the old rules (bugs and started work to the next version, ideas to the last)
goes away.

Alternatives: keyword rules cannot tell what an issue is about. A paid model costs money. An agent
on a schedule needs a running session and more quota than one short request per issue. Asking two
reviewers doubles the cost for a choice that a person can change with one click.

## Abstraction

`scripts/lib/milestones.ts` keeps the pure rules. A new `scripts/lib/triage.ts` builds the request
and checks the answer, and reuses `scripts/lib/reviewers.ts` for who to ask; the one place that
sends a request moves out of `scripts/review.ts` so both use it. `release-pr.ts` and the `gate`
check ask one shared function for the next complete version. `board.yml` gets a job `triage` with
the reviewer keys.

## Security

- Issue texts come from strangers. They are sent as data, and the only effects a model can have are
  one milestone from the list, one label and a short comment.
- The comment has no links, mentions, images or markup taken from the answer.
- The job with the keys runs only on `issues` and timer events, so with the code of `main`, and
  may write issues only. Keys never appear in comments or logs.
- At most 5 issues a run and a cut text keep a flood of issues from using up the free quota that
  the AI review needs.
- Only public issue texts leave the repository.

## Performance

One request of a few thousand tokens for each new issue, inside the free tiers. Upkeep and the
completeness check read the milestone list and need no further requests for each issue.

## Verification

| Criterion  | Test                                                                               |
| ---------- | ---------------------------------------------------------------------------------- |
| 1, 2, 11   | review of the Releases and Issues pages                                            |
| 3, 4, 6    | unit (`triage`): placed, unsure, unknown answer, no reviewer, already set, the cap |
| 3 security | unit: a hostile text and a hostile answer change nothing but the allowed three     |
| 5          | unit: the request names the released version and the goals                         |
| 7, 8       | unit (`milestones`): after a patch and after a minor release                       |
| 9          | unit (`release-pr`): incomplete, complete, empty patch milestone                   |
| 10         | unit (`gate`): version differs, version matches                                    |
| 12         | review of `AGENTS.md`                                                              |
