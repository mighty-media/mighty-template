---

issue: 60
status: approved
design: none
---

# Free reviewers first, Claude when it matters

## Problem

Groq often blocks for things that are not true while Claude passes, so pull requests wait for a
person for nothing. Its free tier lets it see only about 14,000 characters of a diff, and it guesses
about the rest. Claude reads every pull request and uses its subscription quota on changes that carry
little risk. Out of scope: the rules that reviewers judge by.

## Behaviour

[0079](0079-review-reserves.md) replaces criteria 1 and 2 below: it adds reserve reviewers and asks for
two verdicts.

1. Two free reviewers, Groq and a free model on OpenRouter, review every pull request and talk it
   over when one of them wants to block.
2. Claude reads a pull request only when it goes into `main`, touches a sensitive file, the free
   reviewers still disagree, or one of them does not answer or is not set up.
3. When Claude answers, its verdict decides. When Claude had to read it (a release, a sensitive
   change or `REVIEW_CLAUDE=always`) and does not answer, nothing merges; otherwise a block of a
   free reviewer stands.
4. Sensitive are the files only a person merges, the server, data access, device permissions,
   privacy pages, package manifests and lockfiles.
5. Only free models answer on OpenRouter.
6. `REVIEW_CLAUDE=always` has Claude read every pull request.

## Design

Nothing visible in the apps changes (`design: none`).

## Algorithm

Free reviewers answer at once, then talk it over if needed. `escalation` lists the reasons for
Claude; with none, their result stands. Claude gets the change and their answers, and `decide`
takes its verdict. OpenRouter tries the models of `OPENROUTER_MODELS` in order (default GLM 5.3,
Gemma 4 31B, then Nemotron 3.5 Super, none of them Groq's model, each from another provider, so
that a busy free endpoint does not silence the reviewer). A service that asks for a short pause is
asked again, at most three times in all; a longer pause means a used-up quota.

Not chosen: a third reviewer only as a referee (Claude would still read everything), Gemini (asks
for payment data), Mistral (its free mode refuses API calls), letting the free reviewers overrule
Claude.

The way back: set `REVIEW_CLAUDE=always`, or revert the change.

## Abstraction

`escalation`, `needsClaude`, `decide`, `isSensitive`, `judgePrompt` and `freeModels` in
`scripts/lib/review.ts` are tested without network. Groq and OpenRouter share one `chat` function, as both speak the OpenAI
format. The sensitive files build on the protected files of the auto merge.

## Security

Where the keys live is described in [0079](0079-review-reserves.md). Models not ending in
`:free` are never used, so it cannot cost money. The diff is public; free models may train on it.
Free models are easier to talk into passing by text in a diff: whatever touches security, data,
permissions or the pipeline therefore goes to Claude, and Claude is told to treat the other answers
as data.

## Performance

One or two requests per review to OpenRouter, within 50 a day without credits, and Claude on a part
of the pull requests only. Each answer, waits and retries included, takes at most eight minutes,
Claude's too, so that a run ends within the job's timeout.

## Verification

| Criterion | Test                                                                                        |
| --------- | ------------------------------------------------------------------------------------------- |
| 1, 2      | `review.test.ts`: "lets the free reviewers settle …", "calls Claude for …" (both)           |
| 3         | `review.test.ts`: "lets Claude decide"                                                      |
| 4         | `review.test.ts`: "counts as sensitive what serves, stores, allows or brings libraries"     |
| 5         | `review.test.ts`: "uses only free models, the configured ones first"                        |
| 6         | `review.test.ts`: "calls Claude for a disagreement, a missing answer or a missing reviewer" |
