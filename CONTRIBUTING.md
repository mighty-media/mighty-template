# Contributing

## Branches

| Branch                       | Meaning                                                         |
| ---------------------------- | --------------------------------------------------------------- |
| `main`                       | Production. Only receives merges from `dev` (and urgent fixes). |
| `dev`                        | Integration. All work is merged here first.                     |
| `feat/…`, `fix/…`, `chore/…` | Short-lived, one topic, created from `dev`.                     |

1. Branch from `dev`, keep the change small.
2. Use [Conventional Commits](https://www.conventionalcommits.org): `feat: add verse search`.
3. Open a pull request into `dev`. CI must be green and the template filled in.
4. Squash merge. Release with a pull request from `dev` into `main`, merged with a merge commit.
5. A fix made directly against `main` is merged back into `dev` right away.

## Before you push

```bash
bun run format
bun run check
bun run build && bun run test:e2e
```

## Repository settings to turn on

Protect `main` and `dev` (pull request required, CI `check` and `native` required, no force push),
set `dev` as the default branch, and mark the repository as a template.
