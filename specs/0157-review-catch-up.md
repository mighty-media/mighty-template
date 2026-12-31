---

issue: 157
status: approved
design: none
---

# Catch up on reviews without a verdict

## Problem

The free reviewers have daily quotas. When they are used up, or a review run is cancelled, the
commit keeps the status "no verdict" until a person starts the review again. Out of scope: more
quota, other reviewers and the rules they judge by.

## Behaviour

1. A pull request waits when it is open, no draft, its newest commit passed `approval`, and
   `ai-consensus` on that commit is missing or an error. A pass or a block is never asked again.
2. Every three hours the waiting pull requests are reviewed again, the longest waiting first, without
   anyone starting it.
3. Before that, each free reviewer is asked once whether it answers. With fewer than two, nothing is
   reviewed, so that Claude's quota is not spent on a review that cannot finish.
4. After a review that still ends without a verdict, the run stops: the others would end the same.
5. At most three pull requests are reviewed in one run.
6. A commit is caught up at most five times. After that a person decides.
7. With nothing waiting, no reviewer is asked at all.
8. A commit whose review is running is not waiting: a missing status counts only an hour after
   `approval`.

## Design

Nothing visible in the apps changes (`design: none`). Comments and statuses look as after any review.

## Data

Nothing new is stored. The open pull requests, their check runs and commit statuses are read from
GitHub. The error statuses on a commit count its earlier attempts.

## Algorithm

1. `review.yml` also runs on a schedule, from the default branch like every review.
2. List the open pull requests and read the status of each newest commit. Keep those that wait
   (criteria 1, 6 and 8), oldest `approval` first.
3. None: end. Otherwise ask the free reviewers as `probe` does. Fewer than two answer: end.
4. Review them one after another and stop as criteria 4 and 5 say.

A run that overlaps with one started by CI is safe: a late pass never replaces a block
([0079](0079-review-reserves.md), criterion 5). The statuses reach the App through the job `prove`,
as for every review.

Not chosen:

- Waiting inside the failed run until the quota resets: it can take a day, and a job has a time limit.
- A schedule at the reset time of one service: each service resets differently.
- Asking Claude without the free reviewers: it spends its subscription and still gives one verdict.

The way back: remove the schedule.

## Abstraction

Which pull requests wait is a pure function in `scripts/lib/review.ts`. `scripts/review.ts` reads
GitHub and reuses its probe and its review. No new package or library.

## Security

Only the code of `main` runs, with the permissions the review has today. No input comes from a pull
request beyond what a review already reads. Criteria 5 and 6 bound what a pull request can spend.

## Performance

At most eight runs a day. A run with nothing waiting makes one request to GitHub for the list and a
few per open pull request, and none to a reviewer. While quota is gone, a run costs one small request
per free reviewer, so at most 8 of OpenRouter's 50 a day.

## Verification

| Criterion | Test                                                                   |
| --------- | ---------------------------------------------------------------------- |
| 1, 6, 8   | `review.test.ts`: which commits wait                                   |
| 2         | `review.test.ts`: the workflow has the schedule                        |
| 3, 7      | `review.test.ts`: nothing is asked without waiting or without two free |
| 4, 5      | `review.test.ts`: stops after a review without verdict and after three |
