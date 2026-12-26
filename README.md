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
  <a href="#documentation"><b>Documentation</b></a> ·
  <a href="#help-us-translators-especially"><b>Translate and help</b></a> ·
  <a href="https://support.mighty-media.org"><b>Ideas and bugs</b></a> ·
  <a href="../../projects"><b>What is being built</b></a>
</p>

## What it can do

{{Two or three sentences: who the app is for and what it helps them with.}}

It starts from a **template**, so the groundwork is already done:

- One codebase for the web, Windows, macOS, Linux, iOS and Android.
- Works offline: everything is saved on your device first.
- Accounts and sync on your own Appwrite, self-hosted or in its cloud.
- A fast website with documentation, rendered for search engines.
- Runs on your own server with Docker.

## Help us, translators especially

**You do not need to write code to help, and translators are among the most valuable helpers:**
every language opens the app to more people. Translating in the browser is planned. Until then, tell
us in the [support portal](https://support.mighty-media.org) which language you can help with.

Ideas, bug reports, testing, writing and code are just as welcome: [how to help](CONTRIBUTING.md).

## Documentation

| I want to …                   | Read                                                        |
| ----------------------------- | ----------------------------------------------------------- |
| try it on my computer         | [Introduction](apps/website/content/docs/index.mdx)         |
| start my own app from this    | [Set up your app](SETUP.md)                                 |
| host it on my own server      | [Self-hosting](apps/website/content/docs/self-hosting.mdx)  |
| put it online and into stores | [Deployment](apps/website/content/docs/deployment.mdx)      |
| help or translate             | [Contributing](CONTRIBUTING.md)                             |
| understand how it is built    | [Architecture](apps/website/content/docs/architecture.mdx)  |
| see how ideas become releases | [Board and roadmap](apps/website/content/docs/planning.mdx) |
| report a security problem     | [Security](SECURITY.md)                                     |

[All documentation](apps/website/content/docs), and how we work: [VALUES.md](VALUES.md) and
[AGENTS.md](AGENTS.md).

## How a change reaches your users

```mermaid
flowchart LR
  idea[Idea or bug] --> portal[Support portal]
  portal --> issue[Planned as issue]
  issue --> spec[Spec and design]
  spec --> pr[Pull request]
  pr --> review[Checks and two AI reviews]
  review --> dev[dev]
  dev --> live[Live tests: web, Docker, desktop, phones]
  live --> person[A person approves]
  person --> main[main = released]
```

Everyone brings ideas and bugs to the [support portal](https://support.mighty-media.org), votes there
and follows the roadmap. The team turns what is planned into issues. For those who like to look
behind the scenes, the [project board](../../projects) moves by itself. AI agents may merge into
`dev` when every check passes; nothing reaches `main` without a person.

## Values

**Love, faith and hope.** Using Media For Go(o)d: apps serve people and glorify God. See
[VALUES.md](VALUES.md).

## Support the project

If this template helps you, you can support the work behind it on
[Ko-fi](https://ko-fi.com/blessed49). Thank you!

## Licence

[EUPL-1.2](LICENSE). Third-party software keeps its own licences: React, TanStack, Fumadocs, Tauri,
Tabler Icons and three.js (MIT or Apache-2.0), IBM Plex (SIL OFL 1.1).
