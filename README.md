<p align="center">
  <img src="apps/app/public/icon.svg" width="112" alt="">
</p>

<h1 align="center">Mighty Template</h1>

<p align="center"><b>{{One sentence that says what the app does}}</b></p>

<p align="center">
  <img alt="Platforms" src="https://img.shields.io/badge/platforms-web%20%7C%20desktop%20%7C%20iOS%20%7C%20Android-blue">
  <img alt="Offline first" src="https://img.shields.io/badge/offline-first-success">
  <img alt="Status" src="https://img.shields.io/badge/status-early%20alpha-orange">
</p>

<p align="center">
  <img src="docs/screenshot.png" width="760" alt="{{What the screenshot shows}}">
  <br><i>{{Caption}}</i>
</p>

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#getting-started">Getting started</a> ·
  <a href="#platforms">Platforms</a> ·
  <a href="#stack">Stack</a> ·
  <a href="#use-as-a-template">Use as a template</a> ·
  <a href="#status">Status</a>
</p>

### 📖 {{First highlight}}

{{One or two sentences.}}

### ✈️ Works offline

Your data lives on your device and syncs when you are online again.

### 🕓 Nothing gets lost

Every change is kept. Any earlier state can be restored.

## Features

|                                     |                                     |
| ----------------------------------- | ----------------------------------- |
| **{{Feature}}**<br>{{What it does}} | **{{Feature}}**<br>{{What it does}} |
| **{{Feature}}**<br>{{What it does}} | **{{Feature}}**<br>{{What it does}} |

## Getting started

```bash
bun install
bun run dev          # app on http://localhost:3000
bun run dev:website  # website and docs on http://localhost:3001
bun run desktop      # native window, needs Rust
bun run check        # lint, types, tests
```

Without a backend everything works locally. To add accounts and sync, see the
[backend guide](apps/website/content/docs/backend.mdx).

## Platforms

| Platform       | How                                   | State              |
| -------------- | ------------------------------------- | ------------------ |
| Web            | Server rendered, installable, offline | tested in Chromium |
| Linux          | Tauri                                 | built and run      |
| Windows, macOS | Tauri                                 | not tested yet     |
| iOS, Android   | Tauri mobile                          | not tested yet     |

## Stack

TanStack Start · React · Fumadocs · Tailwind CSS · Tauri 2 · SQLite · Appwrite · Rust · Bun.
Reasons and folder layout: [architecture](apps/website/content/docs/architecture.mdx).

## Use as a template

Click **Use this template**, then:

```bash
bun run new-app --name "My App" --identifier com.company.myapp --domain myapp.com --color "#2f6fed"
```

Fill the placeholders (`git grep "{{"`). Details: [start a new app](apps/website/content/docs/new-app.mdx).

## Status

{{What works, what is missing, what comes next.}}

## Contributing and security

[CONTRIBUTING.md](CONTRIBUTING.md) · [SECURITY.md](SECURITY.md) · [CLAUDE.md](CLAUDE.md)

## License

{{License}}. Third-party notices: React, TanStack, Fumadocs, Tauri, Tabler Icons, three.js (MIT or
Apache-2.0) and IBM Plex (SIL OFL 1.1).
