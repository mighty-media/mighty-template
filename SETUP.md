# Set up your app

From **Use this template** to a running app. Follow the steps in order. Where something costs
money, it says so.

## What you need

- A [GitHub](https://github.com) account.
- On your computer: [Git](https://git-scm.com), [Bun](https://bun.sh) and the
  [GitHub CLI](https://cli.github.com). Only for desktop apps: [Rust](https://rustup.rs).
- For accounts and sync: [Appwrite Cloud](https://cloud.appwrite.io), where the managed
  PostgreSQL database is **paid** (about 10 USD per database a month), or your own server, which is
  free apart from the server ([self-hosting](apps/website/content/docs/self-hosting.mdx)).
- For the AI review: free [Groq](https://console.groq.com/keys) and
  [OpenRouter](https://openrouter.ai/settings/keys) keys; optionally, as a reserve, a
  [Cloudflare Workers AI](https://dash.cloudflare.com/profile/api-tokens) key, and Claude.

## 1. Make your copy

On the template page click **Use this template → Create a new repository**.

## 2. Get it on your computer

```bash
git clone https://github.com/YOUR-NAME/YOUR-APP.git
cd YOUR-APP
bun install
bun run dev        # open http://localhost:3000
```

## 3. Give it your name

```bash
bun run new-app --name "My App" --identifier com.company.myapp --domain myapp.com --color "#2f6fed"
```

- Replace `apps/app/public/icon.svg`, then run `cd apps/app && bunx tauri icon public/icon.svg`.
- Fill every `{{placeholder}}`: `git grep "{{"` lists them (README, imprint, privacy), and
  `git grep -F "[[" messages` those in the texts of the app and the website.

```bash
git add -A
git commit -m "chore: name the app"
git push
```

> **Connect your own domain.** Every address in the template is a placeholder such as
> `example.com`. Nothing is reachable under it: you have to connect your own domain, Appwrite and,
> if you use them, the support portal and analytics.
> [Connect your domain and services](apps/website/content/docs/domains.mdx) lists each address and
> where to enter it.

## 4. Set up GitHub

```bash
gh auth login
bun run bootstrap
```

This creates the branches `dev` and `main`, the labels, the environments, the branch rules, the key
that keeps `dev` level with `main`, and the security features, and lists what it could not do. Some
features (branch rules, CodeQL) are free only for public repositories.

With the branch rules, only owners can merge into `main` (tick the bypass box when merging), and
only from `dev`. After a release the workflow **Sync dev** brings it back into `dev`. Into `dev`,
pull requests of agents merge by themselves; anything that needs a person merges once an admin adds
the label `merge: approved`.

No terminal? Import the branch rules in the browser: **Settings → Rules → Rulesets → New ruleset →
Import a ruleset**, once each with `dev.json`, `main.json` and `main-owners.json` from
`.github/rulesets/`. `main` requires a deployment to the environment `from-dev`, so create it:
**Settings → Environments → New environment** `from-dev`, allowing only the branch `dev` under
**Deployment branches and tags**. The key needs one command, `ssh-keygen -t ed25519 -f sync-key` (press Enter
twice, no passphrase), then:

1. **Settings → Deploy keys → Add deploy key**: paste `sync-key.pub` and allow write access. An
   organization may have deploy keys off: its **Settings → Member privileges → Deploy keys**.
2. **Settings → Environments → New environment** `sync`: allow only the branch `main`, and add the
   secret `SYNC_KEY` with the content of `sync-key`.
3. Delete both files.

## 5. Create the Appwrite projects

Make two projects: one for testing (`my-app-dev`) and one for your users (`my-app`). In each:

1. On the project's **Overview**, add web platforms for `localhost`, for your app's domain and,
   for the desktop and phone apps, `tauri.localhost`.
2. Create an **API key** with these scopes: `databases.read`, `databases.write`, `functions.read`,
   `functions.write`, `execution.write`, `users.read`, `users.write`. Keep it secret.
3. Create the database, its tables and the server function (**paid**):

```bash
APPWRITE_ENDPOINT=https://<region>.cloud.appwrite.io/v1 \
APPWRITE_PROJECT_ID=<project id> APPWRITE_API_KEY=<key> \
bun run appwrite:deploy --create-database
```

## 6. Publish with Appwrite Sites

In each project: **Sites → Create site → connect your repository**, once for the app and once for
the website. Choose the branch `dev` for the test project and `main` for the other.

| Setting   | App site                                   | Website site                          |
| --------- | ------------------------------------------ | ------------------------------------- |
| Framework | TanStack Start                             | Other                                 |
| Install   | `bun install`                              | `bun install`                         |
| Build     | `bun run --filter @app/app build`          | `bun run --filter @app/website build` |
| Output    | `./apps/app/.output`                       | `./apps/website/dist/client`          |
| Variables | `APPWRITE_ENDPOINT`, `APPWRITE_PROJECT_ID` | none                                  |

## 7. Tell GitHub where everything is

**Reviewer keys** go to your organisation: **Settings → Secrets and variables → Actions → New
organization secret**. Under **Repository access** choose **Selected repositories** and pick this
one. Set `GROQ_API_KEY` and `OPENROUTER_API_KEY`; optionally
`CLOUDFLARE_API_TOKEN` with `CLOUDFLARE_ACCOUNT_ID`, `CLAUDE_CODE_OAUTH_TOKEN` (run
`claude setup-token`) or `ANTHROPIC_API_KEY`.

A workflow on any branch of a selected repository can read these keys, so everyone who may push
there can. To keep them to `main`, or if the repository belongs to a person or is private on the
free plan, add them to the environment `ai` instead. A key there takes precedence over the
organisation's.

Everything else goes to your repository: **Settings → Environments**.

| Environment   | Add                                                                                                                                                                                                       |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `development` | variables `APPWRITE_ENDPOINT`, `APPWRITE_PROJECT_ID`, `DEV_APP_URL`, `DEV_WEBSITE_URL` of the test project; secret `APPWRITE_API_KEY`                                                                     |
| `roadmap`     | secret `PROJECT_TOKEN` for the board; for the support portal variables `QUACKBACK_URL`, `QUACKBACK_BOARD` and secret `QUACKBACK_API_KEY`: see [Board and roadmap](apps/website/content/docs/planning.mdx) |

Groq and a free model on OpenRouter review every pull request, Cloudflare steps in when
one of them is silent, and Claude reads only the ones they may not settle alone
([how](apps/website/content/docs/pull-requests.mdx#the-ai-review)). OpenRouter's
free models need no credits (about 50 requests a day). If a review says `OpenRouter answered 404`,
allow free models that may train on your inputs under
[openrouter.ai/settings/privacy](https://openrouter.ai/settings/privacy); for a public repository
that is fine.

A change passes the AI review only with two verdicts, so set up at least two reviewers. After
adding their keys or the support portal, run `bun run bootstrap` again: the branch rules then require
the AI review, and GitHub issues close to the public, so that users write to the portal.

## 8. Check that it works

1. Make a small change on a new branch from `dev` and open a pull request into `dev`. Under
   **Checks** you see CI, the spec gate and the AI review.
2. After the merge, **Actions → Live tests** tests the running app. When everything is green, a
   pull request "release dev into main" appears.
3. Approve and merge it. That is a release: under **Releases** you find it with its version.

## More reviews and reports (optional, free for public repositories)

- **Mergify**, a merge queue: a pull request behind `dev` is brought up to date and tested again
  before it merges. Install [Mergify](https://github.com/apps/mergify) for this repository only,
  give it no bypass on a branch rule, and add the repository variable `MERGE_QUEUE` with the value
  `mergify` (**Settings → Secrets and variables → Actions → Variables**). It reads its config from
  `main`, so it takes over after your next release.
- **Appwrite Reviews**, Appwrite's AI review: in the Appwrite Console, switch it on for this
  repository (Repositories tab) with the strength **Basic**. The 100 free credits a month are then
  about ten reviews. It reads `AGENTS.md`.
- **Codecov**, coverage on every pull request: install the app from
  [codecov.io](https://about.codecov.io/) and add the repository. CI uploads without a token.

## Your first feature

1. Open an issue with the **Team: feature** form.
2. Copy [specs/0000-template.md](specs/0000-template.md) to `specs/<issue number>-name.md` and
   write the problem and the behaviour.
3. Visible change? Draw it in OpenPencil and add the label `design: approved` when you like it.
4. Fill in the other sections and open a `docs:` pull request.
5. Build it in a `feat:` pull request with a line `Spec: specs/<issue number>-name.md`.

More in [specs/README.md](specs/README.md) and [CONTRIBUTING.md](CONTRIBUTING.md).

## Not included yet

Analytics is planned; see the issues of the template. Translating is
[described here](apps/website/content/docs/languages.mdx), sending releases to app stores
[here](apps/website/content/docs/native.mdx).
