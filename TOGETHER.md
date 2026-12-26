# What belongs together

Some things describe each other: change one and the other is out of date. This is the one list of
them. Read it before you open a pull request.

One file of the third column is enough; what needs each of two places gets a row per place.
The `gate` check reads this table for every pull request into `dev`. When a file of the second
column changes and nothing of the third does, it refuses and says what is missing. Either update
it in the same pull request, or say why nothing needs to change, one line per name in the
description:

```text
Unchanged: backend — only renamed a local variable
```

A name is one word and stays the same once it is used. A path starting with `!` is left out. New things that
belong together get a row here, in the pull request that creates them.

| Name         | When this changes                                                                                                                                                                                                                                                                                                                                                | Change with it                                                        | What has to stay true                                                                     |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| pipeline     | `.github/workflows/**`, `.github/rulesets/**`, `.github/pull_request_template.md`, `.github/review/rules.md`, `scripts/{auto-merge,board,package-app,release,release-pr,review,spec-gate,scope,live-report,sync}.ts`, `scripts/lib/{automerge,board,changelog,gate,issues,live,packaging,release,release-pr,review,roadmap,scope,stage,stages,sync,together}.ts` | `CONTRIBUTING.md`, `apps/website/content/docs/**`                     | How changes are checked, merged and released, and how the board moves, reads as it works. |
| setup        | `scripts/{bootstrap,identity,new-app}.ts`, `scripts/lib/{bootstrap,project}.ts`, `app.config.json`                                                                                                                                                                                                                                                               | `SETUP.md`, `apps/website/content/docs/new-app.mdx`                   | Starting a new app works by following the guide.                                          |
| backend      | `appwrite/**`, `functions/**`, `!functions/**/tests.rs`, `scripts/{appwrite-deploy,migrate}.ts`                                                                                                                                                                                                                                                                  | `apps/website/content/docs/{backend,data-and-sync}.mdx`               | The backend and sync docs describe what runs.                                             |
| hosting      | `deploy/**`                                                                                                                                                                                                                                                                                                                                                      | `apps/website/content/docs/{self-hosting,deployment}.mdx`, `SETUP.md` | Someone can publish and self-host with the written steps.                                 |
| native       | `packages/platform/src/**`, `!packages/platform/src/**/*.test.ts`, `apps/app/src-tauri/src/**`                                                                                                                                                                                                                                                                   | `apps/website/content/docs/native.mdx`                                | What the desktop and phone apps can do is documented.                                     |
| privacy      | `appwrite/migrations/**`                                                                                                                                                                                                                                                                                                                                         | `apps/app/src/routes/legal.privacy.tsx`                               | The privacy page of the app names all data that is stored.                                |
| privacy_docs | `appwrite/migrations/**`                                                                                                                                                                                                                                                                                                                                         | `apps/website/content/docs/privacy.mdx`                               | The privacy docs name the same data.                                                      |
| version      | `apps/app/src-tauri/tauri.conf.json`                                                                                                                                                                                                                                                                                                                             | `apps/app/src-tauri/Cargo.toml`                                       | Both carry the same version, the one of the milestone.                                    |
| rules        | `AGENTS.md`                                                                                                                                                                                                                                                                                                                                                      | `.github/review/rules.md`, `CONTRIBUTING.md`                          | AI reviewers and people are held to the same rules.                                       |
| diagrams     | `apps/website/diagrams/*.{mmd,json}`                                                                                                                                                                                                                                                                                                                             | `apps/website/public/diagrams/*.svg`                                  | The pictures match their sources.                                                         |

## Written by itself

Never edit these by hand; change their source instead.

| What                             | Source                                                        |
| -------------------------------- | ------------------------------------------------------------- |
| Release notes and changelog      | the milestone's description, its closed issues, commit titles |
| Project board and public roadmap | the `status: …` labels of the issues                          |
