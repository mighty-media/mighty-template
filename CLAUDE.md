# CLAUDE.md

Rules for AI assistants and humans working in this repository. Explanations for people live in
`apps/website/content/docs`.

## What this is

TanStack Start app and website, Tauri 2 native shell, SQLite on every platform, own sync with
Appwrite, Rust functions. Bun workspaces.

## Commands

| Task                    | Command                                                 |
| ----------------------- | ------------------------------------------------------- |
| Develop                 | `bun run dev`, `bun run dev:website`, `bun run desktop` |
| Lint, types, unit tests | `bun run check`                                         |
| Format                  | `bun run format`                                        |
| Browser tests           | `bun run build && bun run test:e2e`                     |
| Native tests            | `cargo test` in `apps/app/src-tauri`                    |

## Architecture rules

- `packages/core`: pure TypeScript, imports nothing. `data` and `platform`: no React.
- UI never writes SQL or calls Appwrite tables. It uses `packages/data`.
- Only `packages/platform` checks which shell it runs in (`data` receives the driver).
- No TanStack Start server functions for app logic: the native app has no server.
- Private data is never rendered on the server. Wrap it in `ClientOnly`.
- Public pages are server rendered and have a title, description and canonical URL.
- Database writes are idempotent. Migrations are append-only.
- Features do not import each other.
- Read the docs of the installed version before using a library API; TanStack Start and Fumadocs
  change often.

## Code

- Everything in English: code, comments, commits, pull requests, documentation.
- Strict TypeScript, no `any` in product code.
- Comments say **why**, especially for data structures, limits and workarounds.
- Small functions, clear names, no abstraction before the second use.
- Pin dependency versions. Every new dependency needs a reason in the pull request.

## Tests

- Every behaviour change in `core`, `data`, `platform` or `scripts` comes with a unit test. Coverage
  stays at 90 percent or more.
- A bug fix starts with a test that fails.
- User flows are covered by Playwright. Never skip or weaken a test to get green.

## Privacy

- Collect only what a feature needs. No tracking, no third-party requests from the UI.
- Rows are readable by their owner only.
- No secrets in the repository or in `VITE_*` variables. No personal data in logs.
- A change in data collection updates the privacy page in the same pull request.

## Git

- Work on a branch from `dev`, open a pull request into `dev`. `main` is production.
- Conventional Commits. See `CONTRIBUTING.md`.
- Never force push shared branches, never commit directly to `main`.
