# Contributing

Thank you! You can help in several ways, not only with code.

- **Translate:** this is especially valuable, and you need no programming: you edit the texts in
  the browser, see [how to translate](apps/website/content/docs/languages.mdx). Or tell us your
  language in the [support portal](https://support.example.com). The AI reviewers check every
  translation for meaning and fit, and a person corrects what they flag.
- **Report a problem or wish:** in the [support portal](https://support.example.com). That
  is the way in for everyone; GitHub issues are for the team and its agents. Please remove
  personal data from texts and screenshots. Security problems go privately, see
  [SECURITY.md](SECURITY.md).
- **See what is being built:** the [project board](../../projects) and the issues.
- **Write code or docs:** read on.

## Branches

A _spec_ is the written plan of a feature; _CI_ are the automatic checks.

| Branch                       | Meaning                                                   |
| ---------------------------- | --------------------------------------------------------- |
| `main`                       | Production. Only releases from `dev`, merged by an owner. |
| `dev`                        | Where work comes together. Tested live after each merge.  |
| `feat/…`, `fix/…`, `chore/…` | Short-lived, one topic, created from `dev`.               |

## How to make a change

1. Pick an issue. Missing one? Suggest it in the portal; the team opens issues.
2. For a feature, [think first](specs/README.md): behaviour, then design, then architecture, then
   code. Anything visible follows [design first](apps/website/content/docs/design.mdx).
3. Branch from `dev` and keep the change small.
4. Use [Conventional Commits](https://www.conventionalcommits.org): `feat: add verse search`.
5. Update what [belongs together](TOGETHER.md) with your change.
6. Open a pull request into `dev` (GitHub proposes `main`, change the base), fill in the template
   and name the issue (`Issue: #12`).
   Merging it closes the issue. For only a part of an issue, write `Refs #12` instead.
7. The checks must pass: `approval` (CI), `gate` (spec, docs and what belongs together) and
   `ai-consensus` (the AI review). Then it [merges](#merging).

## Merging

Pull requests of AI agents, and minor and patch updates of Dependabot, merge into `dev` by
themselves when every check passes and they leave the [protected files](#protected-files) alone.
Everything else waits for a person: an admin or maintainer reads it and adds the label
**`merge: approved`**. A push after that takes the approval away. The label `hold` keeps a pull
request out whatever else is true.

With the merge queue ([Mergify](https://mergify.com), on when the repository variable `MERGE_QUEUE`
is `mergify`), a pull request behind `dev` is brought up to date and checked again before it is
squashed, and `fix:` and `revert:` go first. The status `merge-rules` says why something waits. To
stop the queue for a while, for example while you read a release, press **Pause** in the
[Mergify dashboard](https://dashboard.mergify.com). Without the queue, the workflow **Auto merge**
squashes one pull request per run.

`main` takes only releases from `dev`, merged by an owner; no queue or bot can.

## Releases and versions

A release is the pull request from `dev` into `main`. It opens by itself after green live tests,
and an owner merges it with a merge commit.

Nothing is created on `main` directly, not even by an owner: its checks have no bypass, and only a
pull request from `dev` passes them. Who may merge is a rule set of its own, which owners skip with
the bypass box. Right after a release the workflow **Sync dev** brings the merge commit into `dev`,
so `dev` is never behind and nobody merges back by hand.

Never turn pull requests into a stack when GitHub offers it: the release pull request comes from
`dev`, so a stacked change would be judged by the rules of `main` and merged there. If it happened,
choose **Unstack** in the stack menu at the top of the pull request.

- **Read the [app map](apps/website/content/docs/app-map.mdx)** before you merge a release, and
  correct what is no longer true.
- **Every release has a milestone**, named by its version `x.y.z`. Its issues are its scope.
- **Every issue gets a milestone by itself** (workflow **Board**): bugs and started work the next
  release, ideas in the backlog the last planned one. Merged work moves into the next release. Move
  an open issue to another milestone whenever you plan differently; that stays.
- **The story of a release** is the milestone's description: a few friendly paragraphs for users,
  in English. It opens the release notes and the changelog, so write it before you merge; the
  release pull request shows the result. What follows a line `---` is for the team only.
- **When to release:** every issue of the milestone is closed (merged into `dev`), the live tests
  on `dev` are green and the version in `apps/app/src-tauri/tauri.conf.json` (and `Cargo.toml`)
  matches the milestone. An issue that is not ready moves to the next milestone.
- **Which number:** `0.y.0` for new features, `0.y.z` for fixes only, which may be released at any
  time. `1.0.0` is the first release for real users of an app made from this template; after that,
  `x` changes when something breaks for those users or their data.
- **Draft first:** a release builds the images and the apps for Linux, Windows, macOS and Android,
  tests each, and becomes public only when all passed
  ([downloads](apps/website/content/docs/native.mdx)). If a job fails, use **Re-run failed jobs**.
- **What a release does:** a tag and notes on GitHub (the story, what is new and what is fixed),
  an entry in the portal's changelog made from them, and the `app`, `website` and `setup` images
  with the version and `latest` on the GitHub container registry.
- **Stores:** the published release then goes to every store that is switched on
  ([stores](apps/website/content/docs/native.mdx#-stores)).
- **After the release:** the workflow closes the milestone. Set the next version only when its
  milestone is complete: a new version that reaches `main` is released at once.

## Before you push

```bash
bun run format
bun run check
bun run build:test && bun run test:e2e
```

## Which checks run

The quick checks run for every change: lint, types, unit and browser tests, the Appwrite function,
secrets, licences and static analysis. The slow ones run only when their part changed
(`scripts/lib/scope.ts`; a path nobody named counts for all of them):

| Check                                     | Runs when this changed                                  |
| ----------------------------------------- | ------------------------------------------------------- |
| Containers, headers and page speed        | app, website, packages, backend, deploy or build files  |
| Live tests in the browser and on the site | the same, without the website's texts                   |
| Rust shell of the native apps             | `apps/app/src-tauri`                                    |
| Live tests on desktop, Android and iOS    | the native shell, `core`, `data`, `platform`, the build |

As long as the version in `tauri.conf.json` is not released yet, everything runs. So set the next
version before you merge `dev` into `main` for a release.

A review bot such as Sourcery only comments. The AI review blocks what it can verify in the diff
and leaves the rest to a person. Two free models, Groq and one on OpenRouter, read every pull request
and talk it over when one wants to block; Cloudflare steps in for one that is silent. A
change passes only with two verdicts. Claude reads one only when it goes into `main`, changes a
[protected file](#protected-files), the server, data access, permissions, privacy, a package
manifest or a lockfile, or when the free models disagree or fewer than two answered; then Claude
decides.
A maintainer can overrule the review with the label `override: ai-review`, which counts for the
version they saw: after a new push it has to be added again. An update that only brings in `dev`,
such as one of the merge queue, keeps the verdict.

## Licence of contributions

By contributing you agree that your contribution is licensed under the [EUPL-1.2](LICENSE), and
that the maintainers may also publish it through app stores (Apple App Store, Google Play,
Microsoft Store, Snap Store and others) under the terms of those stores, as part of this project
and of the apps they build from it. Contribute only what you have the right to license this way.

## Protected files

A person approves changes to [the foundation](AGENTS.md#the-foundation-is-fixed):

- `.github/`, `scripts/`, `deploy/` and `bunfig.toml`, which run with keys or on servers,
- `AGENTS.md`, `CLAUDE.md`, `VALUES.md`, `TOGETHER.md`, `LICENSE`, `biome.json` and `deny.toml`,
- new libraries, new packages and files outside the known folders,
- changes to existing migrations, because the database history only grows.

A person also approves every new [spec](specs/README.md), every approval and every change to an
approved spec, because merging a spec approves it.

Changed tests and new migrations are listed in the release pull request for a closer look.
