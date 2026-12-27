---

issue: 119
status: approved
design: pending
---

# One home for every fact, and docs that are worth copying

## Problem

People and AI agents find the same facts in several places, and the copies drift apart:

| Fact                              | Written today in                                                                                                          |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Setting up a new app              | `SETUP.md`, `new-app.mdx`, README                                                                                         |
| Branches, merging and releases    | `CONTRIBUTING.md`, `pull-requests.mdx`, `how-a-change-happens.mdx`, `planning.mdx`, `deployment.mdx`, README, `AGENTS.md` |
| Which checks run                  | `CONTRIBUTING.md`, `pull-requests.mdx`                                                                                    |
| AI review                         | `CONTRIBUTING.md`, `pull-requests.mdx`, `automation.mdx`, `SETUP.md`                                                      |
| Protected files                   | `CONTRIBUTING.md`, `pull-requests.mdx`, `AGENTS.md`                                                                       |
| Stages of an issue and milestones | `planning.mdx`, `issues-and-releases.mdx`, `specs/README.md`, `CONTRIBUTING.md`                                           |
| Translating and helping           | README, `CONTRIBUTING.md`, `contributing.mdx`                                                                             |
| Appwrite Sites, keys and deploy   | `SETUP.md`, `backend.mdx`, `deployment.mdx`, `self-hosting.mdx`                                                           |
| Rules for code and security       | `AGENTS.md`, `.github/review/rules.md`                                                                                    |

The docs are one flat list of pages. They are a weak start for the apps made from the template,
which need documentation for the people who use the app as well as for those who build it.

Out of scope: the look of the docs (#112), versioned docs (#15), translated docs, and the text of
`VALUES.md`.

## Behaviour

1. `AGENTS.md` says that every fact, rule and instruction has one home, names the homes and asks
   to link instead of copying:

   | What                                  | Home                                  |
   | ------------------------------------- | ------------------------------------- |
   | Rules for agents and people, commands | `AGENTS.md`                           |
   | How things work and how to do them    | the docs, `apps/website/content/docs` |
   | What a change decided, and why        | its spec in `specs/`                  |
   | Values                                | `VALUES.md`                           |
   | What is planned                       | GitHub issues and milestones          |

2. The only Markdown files outside the docs, `specs/`, `.github/` and tool folders are
   `README.md`, `AGENTS.md`, `CLAUDE.md` and `VALUES.md`. A unit test fails for any other one.
3. `SETUP.md`, `CONTRIBUTING.md`, `TOGETHER.md` and `specs/README.md` become docs pages and are
   removed. Scripts, workflow messages and links point to the pages.
4. Files GitHub looks for stay where GitHub finds them:

   | File                      | Why it stays                                              | Content                                        |
   | ------------------------- | --------------------------------------------------------- | ---------------------------------------------- |
   | `README.md`               | The front page of the repository                          | What it is and where to read on, no procedures |
   | `.github/CONTRIBUTING.md` | GitHub links it on new issues and pull requests           | Links only                                     |
   | `.github/SECURITY.md`     | GitHub shows its text under Security; the docs link to it | How to report                                  |
   | `LICENSE`                 | GitHub and package tools read it in the root              | The licence                                    |
   | `AGENTS.md`, `CLAUDE.md`  | Agents read them in the root; `CLAUDE.md` only imports    | Rules                                          |

5. `gate` reads the list of what belongs together from its docs page. Without that page it reads
   `TOGETHER.md` until the next release. When the base branch has neither, it refuses, unless the
   pull request itself adds the page. Dependabot stays exempt from this check, as today.
6. A change to that page or to the page with the licence of contributions still waits for a
   person.
7. The AI reviewers flag a fact that a change states a second time. `.github/review/rules.md`
   stays the one deliberate copy, a short digest of `AGENTS.md`: a reviewer with little room reads
   only that file and cannot follow a link. The row `rules` of the list keeps the two together.
8. The docs have two tabs. **Use** is for the people who use an app and holds the skeleton of its
   product docs, with `{{placeholders}}` that `git grep "{{"` lists. **Build** is for developers,
   in groups, in the manner of appwrite.io/docs:

   | Group      | Pages                                                                                  |
   | ---------- | -------------------------------------------------------------------------------------- |
   | Start      | Overview with cards, Quick start, Create your app, Your first feature, Domains         |
   | Build      | Architecture, Data and sync, Backend, Native apps                                      |
   | Run        | Deployment, Self-hosting, Releases, Stores                                             |
   | Contribute | Help out, Translate, How a change happens, Pull requests, Specs, What belongs together |
   | Project    | Board and roadmap, AI and automation, Privacy, Licence of contributions                |

9. A larger topic is a folder with the same order: **Overview, Quick start, Guides, Reference**.
   Every page has a title, one sentence on what it is for, numbered steps where something is done,
   and links to the next page. The docs explain how to add a page in this pattern.
10. Every docs page is also served as plain Markdown, and `/llms.txt` lists them, made from the
    same source at build time, so that AI agents read what people read.
11. Pages that other open work adds (design, app map, languages) keep their content and move into
    these groups.

## Design

The two tabs and the grouped sidebar are visible. They use the standard Fumadocs sidebar, cards,
steps and tabs, are drawn in OpenPencil with the template's design (#112), and the owner approves
that drawing with `design: approved` before the second pull request is built. Moving the files
(first pull request) and the Markdown pages (third) change no screen.

## Algorithm

Three pull requests, in this order, each after the open changes to the same files are in `dev`:

1. **One home.** Move the four files with `git mv`, so that their history stays, merge in what the
   matching docs page already says, and delete the copies. Point `scripts/`, workflow messages,
   `scripts/identity.ts`, the pull request template and README to the new places. Write the rule
   into `AGENTS.md`, the review rules and the list of what belongs together. Add the test.
2. **Groups.** Sort the pages into tabs and groups with `meta.json`, cut every page down to its
   own facts, and write the missing overviews, quick starts and the product skeleton.
3. **For AI.** Add the Markdown pages and `/llms.txt` with Fumadocs, prerendered like the pages.

Where one text is really needed in two places, the page includes it from its home at build time
with Fumadocs' `<include>` instead of copying it.

Alternatives considered:

- **Only link from the root files to the docs** and keep them: the root stays crowded, and stubs
  invite text to grow back.
- **A check that finds duplicate sentences:** misses reworded copies, which are most of them, and
  flags quotes. The AI reviewers judge meaning.
- **A GitHub wiki or a separate docs repository:** outside the pull request checks, so docs would
  fall behind again.

## Abstraction

No new package or library. `scripts/lib/together.ts` keeps reading a Markdown table; only the
path changes and is named in one constant that the gate, the review and the auto merge share. The
docs stay plain `.mdx` files, so a derived app adds a page by adding a file.

## Security

The list of what belongs together and the licence page move into a folder that agents may merge
by themselves, so both are named among the protected files; the test of the protected files covers
them. The gate still reads the list from the base branch, and refuses when it is missing instead
of passing silently. All docs are public and hold no secrets and no real domains.

## Performance

No cost while the app runs. The website is static: the Markdown pages and `/llms.txt` are written
once at build time and add a few hundred kilobytes to it. The unit test lists tracked files once.

## Verification

1, 7, 8, 9, 11: review of the pages and rules. 2: a test in `scripts/test/` over the tracked
files. 3: the same test, and the existing test that every path of the list exists. 4: review. 5:
`scripts/test/gate.test.ts`. 6: `scripts/test/automerge.test.ts`. 8, 10: the website's browser
tests: both tabs render, a page answers as Markdown and `/llms.txt` lists it.

## Way back

Revert the pull requests. The files come back as they were, and nothing is stored anywhere else.
