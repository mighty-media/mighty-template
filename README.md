<p align="center">
  <img src="apps/app/public/icon.svg" width="96" alt="">
</p>

<h1 align="center">Mighty Template</h1>

<p align="center"><b>{{One sentence that says what the app does}}</b></p>

<p align="center">
  <a href="https://github.com/mighty-media/mighty-template/actions/workflows/ci.yml"><img alt="CI checks" src="https://github.com/mighty-media/mighty-template/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://codecov.io/gh/mighty-media/mighty-template"><img alt="Test coverage" src="https://codecov.io/gh/mighty-media/mighty-template/graph/badge.svg"></a>
  <a href="https://github.com/mighty-media/mighty-template/releases"><img alt="Latest release" src="https://img.shields.io/github/v/release/mighty-media/mighty-template?label=%F0%9F%9A%80%20release&color=8b5cf6"></a>
  <a href="apps/website/content/docs/native.mdx"><img alt="Runs on web, desktop, iOS and Android" src="https://img.shields.io/badge/%F0%9F%93%B1%20runs%20on-web%20%7C%20desktop%20%7C%20iOS%20%7C%20Android-3b82f6"></a>
  <a href="apps/website/content/docs/contributing.mdx"><img alt="Translators welcome" src="https://img.shields.io/badge/%F0%9F%8C%8D%20translators-welcome-ec4899"></a>
  <a href="LICENSE"><img alt="Licence EUPL 1.2" src="https://img.shields.io/badge/licence-EUPL--1.2-22c55e"></a>
  <img alt="Status: early alpha" src="https://img.shields.io/badge/status-early%20alpha-f97316">
</p>

<p align="center">
  <a href="SETUP.md"><b>🧰 Set up your app</b></a> ·
  <a href="#-documentation"><b>📚 Documentation</b></a> ·
  <a href="apps/website/content/docs/contributing.mdx"><b>🌍 Translate and help</b></a> ·
  <a href="https://support.example.com"><b>💡 Ideas and bugs</b></a> ·
  <a href="../../projects"><b>🚧 What is being built</b></a>
</p>

## ✨ What it can do

{{Two or three sentences: who the app is for and what it helps them with.}}

It starts from a **template**, so the groundwork is already done:

- 🌐 **One codebase** for the web, Windows, macOS, Linux, iOS and Android.
- 📴 **Works offline:** everything is saved on your device first.
- 🔐 **Accounts and sync** on your own Appwrite, self-hosted or in its cloud.
- ⚡ **A fast website** with documentation, rendered for search engines.
- 🐳 **Runs on your own server** with Docker.

## 🤝 Help us, translators especially

**You do not need to write code to help, and translators are among the most valuable helpers:**
every language opens the app to more people. You translate in the browser:
[how to translate](apps/website/content/docs/languages.mdx). Or tell us in the
[support portal](https://support.example.com) which language you can help with.

Ideas, bug reports, testing, writing and code are just as welcome: see
[how to help](apps/website/content/docs/contributing.mdx) 💛

## 📚 Documentation

| I want to …                      | Read                                                          |
| -------------------------------- | ------------------------------------------------------------- |
| 🚀 try it on my computer         | [Introduction](apps/website/content/docs/index.mdx)           |
| 🧰 start my own app from this    | [Set up your app](SETUP.md)                                   |
| 🔌 connect my domain             | [Domains and services](apps/website/content/docs/domains.mdx) |
| 🐳 host it on my own server      | [Self-hosting](apps/website/content/docs/self-hosting.mdx)    |
| 📦 put it online and into stores | [Deployment](apps/website/content/docs/deployment.mdx)        |
| 🌍 help or translate             | [Help out](apps/website/content/docs/contributing.mdx)        |
| 🧱 understand how it is built    | [Architecture](apps/website/content/docs/architecture.mdx)    |
| 🗳️ see how ideas become releases | [Board and roadmap](apps/website/content/docs/planning.mdx)   |
| 🔒 report a security problem     | [Security](SECURITY.md)                                       |

[All documentation](apps/website/content/docs), and how we work: [VALUES.md](VALUES.md) and
[AGENTS.md](AGENTS.md).

## 🔄 How a change reaches your users

```mermaid
flowchart LR
  idea["💡 Idea or bug"] --> portal["🗳️ Support portal"]
  portal --> issue["📌 Planned as issue"]
  issue --> spec["📝 Spec and design"]
  spec --> pr["🔀 Pull request"]
  pr --> review["🤖 Checks and two AI reviews"]
  review --> dev["🌱 dev"]
  dev --> live["🧪 Live tests: web, Docker, desktop, phones"]
  live --> person["🙋 A person approves"]
  person --> main["🚀 main = released"]
  classDef people fill:#fde68a,stroke:#d97706,color:#1f2937
  classDef work fill:#bfdbfe,stroke:#2563eb,color:#1f2937
  classDef checks fill:#ddd6fe,stroke:#7c3aed,color:#1f2937
  classDef done fill:#bbf7d0,stroke:#16a34a,color:#1f2937
  class idea,portal,person people
  class issue,spec,pr,dev work
  class review,live checks
  class main done
```

Everyone brings ideas and bugs to the [support portal](https://support.example.com), votes there
and follows the roadmap. The team turns what is planned into issues. For those who like to look
behind the scenes, the [project board](../../projects) moves by itself. AI agents may merge into
`dev` when every check passes; nothing reaches `main` without a person.

## 💛 Values

**❤️ Love, 🙏 faith and 🌅 hope.** Using Media For Go(o)d: apps serve people and glorify God. See
[VALUES.md](VALUES.md).

## ☕ Support the project

If this template helps you, you can support the work behind it. Thank you! 🙏

[![Support me on Ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/blessed49)

## 📄 Licence

[EUPL-1.2](LICENSE). Third-party software keeps its own licences: React, TanStack, Fumadocs, Tauri,
Tabler Icons and three.js (MIT or Apache-2.0), IBM Plex (SIL OFL 1.1).
