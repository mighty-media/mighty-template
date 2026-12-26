<p align="center">
  <img src="apps/app/public/icon.svg" width="96" alt="">
</p>

<h1 align="center">Mighty Template</h1>

<p align="center"><b>{{One sentence that says what the app does}}</b></p>

<p align="center">
  <img alt="Platforms" src="https://img.shields.io/badge/runs%20on-web%20%7C%20desktop%20%7C%20iOS%20%7C%20Android-blue">
  <img alt="Licence" src="https://img.shields.io/badge/licence-EUPL--1.2-green">
  <img alt="Status" src="https://img.shields.io/badge/status-early%20alpha-orange">
</p>

<p align="center">
  <a href="SETUP.md"><b>Set up your app</b></a> ·
  <a href="CONTRIBUTING.md"><b>Contribute</b></a> ·
  <a href="https://support.mighty-media.org"><b>Ideas and bugs</b></a> ·
  <a href="../../projects"><b>What is being built</b></a>
</p>

## What is this?

{{Two or three sentences: who the app is for and what it helps them with.}}

This repository starts from a **template**: an app without features yet, with accounts, sync,
offline use and a website already working. You add the features; the plumbing is done.

## Start in five minutes

You only need [Bun](https://bun.sh).

```bash
bun install
bun run dev            # the app:  http://localhost:3000
bun run dev:website    # website and docs: http://localhost:3001
```

No account or server is needed to try it: everything is saved on your computer. To add accounts
and sync, publish it or ship it to phones, follow **[SETUP.md](SETUP.md)** step by step.

## Where everything is

| Folder                                   | What you find there                                      |
| ---------------------------------------- | -------------------------------------------------------- |
| [`apps/app`](apps/app)                   | The app itself: web, Windows, macOS, Linux, iOS, Android |
| [`apps/website`](apps/website)           | The public website and the documentation                 |
| [`packages/core`](packages/core)         | The rules of the app, with no dependencies               |
| [`packages/data`](packages/data)         | Saving on the device and syncing                         |
| [`packages/ui`](packages/ui)             | Buttons, inputs, cards, colours and fonts                |
| [`packages/platform`](packages/platform) | What differs between web, desktop and phones             |
| [`packages/three`](packages/three)       | The 3D scene of the website                              |
| [`functions/api`](functions/api)         | The small part that runs on the server (Rust)            |
| [`appwrite`](appwrite)                   | Changes to the database, and the server's messages       |
| [`specs`](specs)                         | Features thought through before they are built           |
| [`deploy`](deploy)                       | Running it on your own server with Docker                |
| [`scripts`](scripts)                     | Automation: setup, checks, board and releases            |
| [`.github`](.github)                     | What GitHub does by itself after every change            |

New words? _Spec_ is the written plan of a feature, _CI_ are the automatic checks, _dev_ is the
branch where work comes together and _main_ is what users get.

## How a change reaches your users

```mermaid
flowchart LR
  idea[Idea or bug] --> issue[Issue]
  issue --> spec[Spec and design]
  spec --> pr[Pull request]
  pr --> review[Checks and two AI reviews]
  review --> dev[dev]
  dev --> live[Live tests: web, Docker, desktop, phones]
  live --> person[A person approves]
  person --> main[main = released]
```

Users bring every idea and bug to the [support portal](https://support.mighty-media.org); the team
turns what is planned into issues. The [project board](../../projects) and the public roadmap move
by themselves as the work goes on. AI agents may merge into `dev` when every check passes. Nothing
reaches `main` without a person.

## Everyday commands

| I want to …                    | Command                             |
| ------------------------------ | ----------------------------------- |
| run the app                    | `bun run dev`                       |
| run the desktop app            | `bun run desktop` (needs Rust)      |
| check everything before a push | `bun run check`                     |
| fix the formatting             | `bun run format`                    |
| test in a real browser         | `bun run build && bun run test:e2e` |
| give the template your name    | `bun run new-app` (see SETUP.md)    |
| set up the GitHub repository   | `bun run bootstrap` (see SETUP.md)  |

## Learn more

- [SETUP.md](SETUP.md): from "Use this template" to a running app.
- [CONTRIBUTING.md](CONTRIBUTING.md): how to help, also without writing code.
- [specs/README.md](specs/README.md): think first, then build.
- [Documentation](apps/website/content/docs): architecture, data and sync, deployment and more.
- [VALUES.md](VALUES.md) and [AGENTS.md](AGENTS.md): what we stand for and how code is written.
- [SECURITY.md](SECURITY.md): report a vulnerability privately.

## Values

**Love, faith and hope.** Using Media For Go(o)d: apps serve people and glorify God. See
[VALUES.md](VALUES.md).

## Support the project

If this template helps you, you can support the work behind it on
[Ko-fi](https://ko-fi.com/blessed49). Thank you!

## Licence

[EUPL-1.2](LICENSE). Third-party software keeps its own licences: React, TanStack, Fumadocs, Tauri,
Tabler Icons and three.js (MIT or Apache-2.0), IBM Plex (SIL OFL 1.1).
