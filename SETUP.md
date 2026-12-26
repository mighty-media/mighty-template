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
- For the AI review: a free [Groq](https://console.groq.com/keys) key; optionally Claude.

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
- Fill every `{{placeholder}}`: `git grep "{{"` lists them (README, website, imprint, privacy).

```bash
git add -A
git commit -m "chore: name the app"
git push
```

## 4. Set up GitHub

```bash
gh auth login
bun run bootstrap
```

This creates the branches `dev` and `main`, the labels, the environments, the branch rules and the
security features, and lists what it could not do. Some features (branch rules, CodeQL) are free
only for public repositories.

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

In your repository: **Settings → Environments**.

| Environment   | Add                                                                                                                                   |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `development` | variables `APPWRITE_ENDPOINT`, `APPWRITE_PROJECT_ID`, `DEV_APP_URL`, `DEV_WEBSITE_URL` of the test project; secret `APPWRITE_API_KEY` |
| `ai`          | secret `GROQ_API_KEY`; optionally `CLAUDE_CODE_OAUTH_TOKEN` (run `claude setup-token`) or `ANTHROPIC_API_KEY`                         |
| `roadmap`     | secret `PROJECT_TOKEN` for the board; optionally Quackback: see [Board and roadmap](apps/website/content/docs/planning.mdx)           |

After adding a reviewer key, run `bun run bootstrap` again, so that the branch rules require the AI
review.

## 8. Check that it works

1. Make a small change on a new branch from `dev` and open a pull request into `dev`. Under
   **Checks** you see CI, the spec gate and the AI review.
2. After the merge, **Actions → Live tests** tests the running app. When everything is green, a
   pull request "release dev into main" appears.
3. Approve and merge it. That is a release.

## Your first feature

1. Open an issue with the **Feature** form.
2. Visible change? Draw it in OpenPencil and add the label `design: approved` when you like it.
3. Copy [specs/0000-template.md](specs/0000-template.md) to `specs/<issue number>-name.md`, fill
   every section and open a `docs:` pull request.
4. Build it in a `feat:` pull request with a line `Spec: specs/<issue number>-name.md`.

More in [specs/README.md](specs/README.md) and [CONTRIBUTING.md](CONTRIBUTING.md).

## Not included yet

Releases with version numbers and app store uploads, translations and analytics are planned; see
the issues of the template.
