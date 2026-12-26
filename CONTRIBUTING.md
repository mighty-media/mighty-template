# Contributing

Thank you! You can help in several ways, not only with code.

- **Report a problem or wish:** [open an issue](../../issues/new/choose). Please remove personal
  data from texts and screenshots.
- **See what is being built:** the [project board](../../projects) and the issues.
- **Write code or docs:** read on.

## Branches

| Branch                       | Meaning                                                  |
| ---------------------------- | -------------------------------------------------------- |
| `main`                       | Production. Only receives releases from `dev`.           |
| `dev`                        | Where work comes together. Tested live after each merge. |
| `feat/…`, `fix/…`, `chore/…` | Short-lived, one topic, created from `dev`.              |

## How to make a change

1. Pick or open an issue.
2. For a feature, [think first](specs/README.md): design, then spec, then code.
3. Branch from `dev` and keep the change small.
4. Use [Conventional Commits](https://www.conventionalcommits.org): `feat: add verse search`.
5. Open a pull request into `dev`, fill in the template and name the issue (`Issue: #12`).
6. The checks must pass: `approval` (CI), `gate` (spec and docs) and `ai-consensus` (two AI
   reviewers). People's branches are merged by a maintainer; pull requests of AI agents are merged
   automatically when everything passes and no protected file changes.

A release is the pull request from `dev` into `main`. It opens by itself after green live tests and
a person approves it.

## Before you push

```bash
bun run format
bun run check
bun run build && bun run test:e2e
```

## Protected files

`.github/`, `scripts/`, `CLAUDE.md`, `VALUES.md`, `LICENSE`, database migrations, lint and test
settings and changed tests are only merged by a person.
