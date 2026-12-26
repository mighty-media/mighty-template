---

issue: 79
status: approved
design: none
---

# Always two verdicts, with reserve reviewers

## Problem

The two free reviewers are often away: Groq's daily quota runs out, and OpenRouter's free models are
busy or rate limited. Claude then reads almost every pull request, or a change passes with one
verdict. Two free services are too few to get two verdicts reliably. Out of scope: the rules that
reviewers judge by.

## Behaviour

This replaces criteria 1 and 2 of [0060](0060-free-first-review.md) and adds to the others.

1. The free reviewers have a fixed order: Groq, OpenRouter, NVIDIA, Cloudflare. Their keys are the
   secrets `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `NVIDIA_API_KEY`, and `CLOUDFLARE_API_TOKEN` with
   `CLOUDFLARE_ACCOUNT_ID`, shared by the organisation or set in the environment `ai`. One whose key
   is not set is left out
   without a note.
2. The first two are asked at once. For each that gives no verdict, the next one is asked, until two
   have answered or none is left. Those who answered talk it over when one wants to block.
3. Claude is asked when fewer than two free reviewers answered, when they disagree, and, as before,
   for a release, a sensitive change or `REVIEW_CLAUDE=always`. A free reviewer that stays silent is
   no reason any more once two others answered.
4. A change passes only with two verdicts, Claude's included, also where only one reviewer is set
   up. With fewer, the status is an error: run the check again, add a key, or let a person decide.
   As before, Claude's verdict decides where it answered; without it, one block is enough to block.
5. A block that another run gave while this one was at work stands: a late pass does not replace it.
6. Each reviewer runs a model of its own, which the comment names and a repository variable changes.
7. A reviewer that was asked and gave no verdict says why in the comment, without keys or account
   ids.

## Design

Nothing visible in the apps changes (`design: none`). The diagram of the AI review is redrawn.

## Algorithm

1. List the free reviewers whose keys are set, in order.
2. Ask the first two in parallel. While fewer than two verdicts are in and reviewers are left, ask
   as many more as verdicts are missing, in parallel.
3. Discussion, `escalation` and `decide` as before, plus the rule of two verdicts.
4. Before posting, look at the commit's `ai-consensus` status again: a block that was not there at
   the start stands. A manual run and an automatic one can overlap, which the concurrency group does
   not prevent.

The worst case is five answers one after another (the first two, two rounds of reserves, the
discussion, Claude) of at most eight minutes each, so the job's timeout rises from 30 to 45 minutes.

| Reviewer   | Default model                  | Variable            |
| ---------- | ------------------------------ | ------------------- |
| Groq       | `openai/gpt-oss-120b`          | `GROQ_MODEL`        |
| OpenRouter | the three below, in turn       | `OPENROUTER_MODELS` |
| NVIDIA     | `minimaxai/minimax-m3.1-flash` | `NVIDIA_MODEL`      |
| Cloudflare | `@cf/zai-org/glm-4.7-flash`    | `CLOUDFLARE_MODEL`  |

OpenRouter's free models, one per provider: `z-ai/glm-5.3:free`, `google/gemma-4-31b-it:free` and
`nvidia/nemotron-3.5-super-vl:free`.

`scripts/bootstrap.ts` requires the check `ai-consensus` only where two reviewers are set up, as it
could never pass with one.

Not chosen:

- Asking all four every time: it spends four quotas and takes longer.
- Cloudflare before NVIDIA: its free 10,000 neurons a day leave the least room.
- Mistral: its [free mode includes no API use](https://docs.mistral.ai/admin/billing-usage/subscriptions).
- Gemini: it asks for payment data.
- Claude as the second reviewer whenever a free one is silent, as today: it spends its quota.

It costs no money. Keeping it means two more keys to renew, and model names that free services
replace often. The way back: remove a key, which leaves that reviewer out, or revert the change.

## Abstraction

`scripts/lib/reviewers.ts` says who the free reviewers are: `freeServices` (in which order, with
which request), `inTurn` (asking until two have answered) and `withoutSecrets`. The rule of two
verdicts is `decide` in `scripts/lib/review.ts`. Both are tested without network, and
A manual run with `probe` asks every free reviewer once and logs who answers, because a reserve's
wrong key would otherwise show only when it is needed.

`scripts/review.ts` only sends the requests. All four services speak the OpenAI format and share
`chat`; a library for one request each is not worth a dependency.

## Security

The keys are organisation secrets for selected repositories, or secrets of the environment `ai`.
The former can be read by a workflow on any branch, so by everyone who may push; the latter only by
runs on `main`. Keys are removed from error messages. A reviewer gets the pull request and the rules it judges by (`rules.md`, `VALUES.md`,
`AGENTS.md`, `TOGETHER.md`). Free services may store them and train on them ([NVIDIA's trial
terms](https://assets.ngc.nvidia.com/products/api-catalog/legal/NVIDIA%20API%20Trial%20Terms%20of%20Service.pdf)
say so in section 3.3), so a private repository sets only the keys it accepts that for. The same
terms allow the free access for testing and evaluation, not in production (section 1.4): the owner
decides by setting the key whether a check before a merge counts. Free models are easier to talk
into passing by text in a diff: sensitive changes still go to Claude, and a pass needs two verdicts.

## Performance

Normally two requests a review, as today; a reserve only when one is silent, and up to two more when
they discuss. On Cloudflare a typical pull request costs about 350 of the 10,000 free neurons a day,
a very large one about 1,100. NVIDIA publishes no limit.

## Verification

| Criterion | Test                                                                                                         |
| --------- | ------------------------------------------------------------------------------------------------------------ |
| 1         | `reviewers.test.ts`: "sets up the free reviewers in their order"                                             |
| 2         | `reviewers.test.ts`: "asks a reserve for each reviewer that gives no verdict"                                |
| 3         | `review.test.ts`: "calls Claude for a disagreement or too few verdicts", "calls Claude for releases …"       |
| 4         | `review.test.ts`: "passes only with two verdicts"; `bootstrap.test.ts`: "requires the review only …"         |
| 5         | `review.test.ts`: "lets no late pass hide a block"                                                           |
| 6         | `reviewers.test.ts`: "gives each a model of its own …", "lets a variable pick every model"                   |
| 7         | `reviewers.test.ts`: "hides keys and the account …"; `review.test.ts`: "says why, without the identifiers …" |
