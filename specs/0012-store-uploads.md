---

issue: 12
status: approved
design: none
---

# Releases reach the app stores

## Problem

A release puts the apps on GitHub only. People who get their apps from a store, above all on
Android phones without Google, neither find them there nor get updates. Out of scope: stores that
need a paid certificate we do not have (Apple), stores whose rules do not allow AI-written code or
automated submissions, and each store's first submission, which a person makes.

## Behaviour

1. Once a release is public, every store that is switched on gets its files. A store is switched on
   by adding its secret to the environment `production`. Without any, a release looks as before and
   the run says which stores were skipped and why.
2. Own F-Droid repository (no account): `https://<owner>.github.io/<repo>/fdroid/repo` lists the
   signed APK of the latest release. F-Droid and compatible apps add it once and then offer
   updates. It needs the Android key and GitHub Pages set to "GitHub Actions".
3. Obtainium (no account): the docs say how to follow the GitHub releases with it.
4. Snap Store: both snaps go to `stable`.
5. Google Play: the `aab` goes to the track named in the variable `PLAY_TRACK`, default `internal`.
6. Samsung Galaxy Store: the APK is uploaded and submitted for review.
7. winget: a pull request to `microsoft/winget-pkgs` with the three `exe` installers.
8. A failing store does not take the release back. Re-running the failed job retries that store
   only, and sending a version twice changes nothing. A release can be sent again by hand, for a
   store switched on later.
9. The docs say for each store what it costs, which account it needs and what to do once by hand,
   which stores are not served and why, and what Google asks of Android developers from 2027.

## Design

`design: none`: no screen changes.

## Algorithm

`release.yml` calls `stores.yml` after `publish`; it can also be started by hand with a version.
One job per store: skip without its secret, download the released files, check them against
`SHA256SUMS`, upload with the store's own tool. A tool's answer "this version is already there"
counts as success. The F-Droid job builds the repository with `fdroidserver`; a second job, without
the key, deploys it to Pages.

New tools, only in CI: `fdroidserver` (AGPL-3.0), Samsung's `fastlane-plugin-galaxystore`
(Apache-2.0) and Microsoft's `wingetcreate` (MIT). `snapcraft` and `fastlane` are used already.
Cost: keeping their versions current. The way back is to delete the store's job; an F-Droid address
that people have added then stops updating.

Considered: release files as the F-Droid repository (the client does not follow the redirect GitHub
answers with); a branch (large files would stay in git); Huawei AppGallery (no official upload
tool, so add it once an account exists and it can be tried); Microsoft Store (needs an MSIX package
that Tauri does not make, so it gets its own spec when wanted); AUR (no new accounts since
June 2026).

Not automated: F-Droid's own catalogue builds from source and takes one request by hand, after which
it follows the tags; IzzyOnDroid refuses AI-written code; Flathub wants the use of AI disclosed and
a person to submit; Apple costs 99 USD a year; Amazon only serves Fire devices; Accrescent takes no
new developers; the stores of Xiaomi, OPPO and vivo mainly serve China and want business accounts.

## Abstraction

A new store is a new job in `stores.yml`. The winget manifest and the F-Droid settings are pure
functions beside the other package descriptions in `scripts/lib/packaging.ts`, made from
`app.config.json` and `tauri.conf.json`. There is no common store interface: the stores share only
the files.

## Security

Each job gets only its own store's secret, installs that store's official tool at a fixed version
and runs no code of the repository with it: what is made from the repository's settings is made in
a job without a secret. A job sends only the released, tested files, checked by hash. The F-Droid
index is signed with the Android key, so there is one key to keep safe, not two. The winget token
has to be a classic token with `public_repo`, which is broad, so use a GitHub account made only for
publishing. The jobs send only from `main`, which only a person merges into.

## Performance

Runs once per release, on free runners. Nothing is added to the app. GitHub Pages has a soft limit
of 100 GB a month, a few thousand downloads of the APK; an F-Droid client fetches only a small
index until there is a new version. A domain of the app's own keeps the address if the repository
moves elsewhere.

## Verification

1, 8: the conditions in `stores.yml`, seen with the first release. 2: the job runs in the pull
request with a throwaway key and checks that the signed index lists the APK. 7: the pull request
run validates the manifest. Manifest and settings: `scripts/test/packaging.test.ts`. 3, 9: review.
The uploads in 4 to 7 cannot be tried without accounts: the docs call them untested until a first
release with a real account has worked.
