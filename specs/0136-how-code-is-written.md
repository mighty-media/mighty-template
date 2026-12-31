---

issue: 136
status: approved
design: none
---

# How code is designed, and how that is checked

## Problem

The template says that a feature is thought through before it is built, but not enough about how.
Nothing says where heavy work runs, how a data structure is chosen, how cost may grow with the
data, or what a comment has to say. Apps made from the template can end up computing in the UI or
loading lists without a limit, and nothing limits how deeply code is nested. `AGENTS.md` asks for
90 percent coverage, but the coverage of the Rust function is not measured: on 2026-12-31 it was
74 percent of the lines and 69 percent of the functions.

Out of scope: rewriting code that exists, except for what the new checks refuse. A Rust crate for
WebAssembly: the first feature that needs one proposes it in its own spec. The coverage of the
native shell, which `AGENTS.md` does not ask for.

## Behaviour

1. `AGENTS.md` states the rules below in a few short lines, because it is the home of rules. A
   new docs page, **How we write code** (`code.mdx`), is the home of how to apply them, with the
   tables and examples, and `AGENTS.md` links to it. `.github/review/rules.md` stays the one
   digest for the AI reviewers.
2. **Where work runs.** React and TypeScript show data and react to input. The first row that
   applies decides:

   | Question                                                  | Place                                                 |
   | --------------------------------------------------------- | ----------------------------------------------------- |
   | Must the result be trusted (rights, money, other users)?  | the Appwrite function, in Rust                        |
   | Can Appwrite or the database do it (filter, sort, count)? | there, with an index and a limit, via `packages/data` |
   | Heavy, and only useful with a connection?                 | the Appwrite function, in Rust                        |
   | Heavy, in the desktop or phone app?                       | a Rust command in Tauri                               |
   | Heavy, in the browser?                                    | Rust compiled to WebAssembly, in a Web Worker         |
   | Otherwise: showing, small transformations, checking input | TypeScript                                            |

   Work is **heavy** when a measurement with the largest expected data shows that it blocks the
   screen for more than 50 milliseconds on a weak phone, the limit of a
   [long task](https://developer.mozilla.org/en-US/docs/Web/API/PerformanceLongTaskTiming).
   WebAssembly is not used without such a measurement, because passing data to it costs time too.
   A heavy rule that is needed in more than one of these places is written once, in Rust. A light
   rule stays in `packages/core`, so that it runs offline everywhere. Where the server has to
   check the same, it checks again in Rust, and a shared test case keeps both alike.
3. **Data structures** follow from the access: what is read, searched and changed how often, and
   how large it can get. The page shows the usual choice in TypeScript, Rust and SQL for order,
   lookup by key, membership, ranges, queues and text search. Built-in structures and sorting are
   used, not own ones. No search through a large list inside a loop over another. Every query
   whose result can grow has a limit or pages.
4. **Pseudocode** is written in a spec only where order or concurrency matter, where there are
   nested loops, recursion or many cases, or where a mistake would lose or corrupt data.
5. **Comments** say why, and in addition what the code cannot show: what the caller must ensure
   and what is guaranteed, edge cases and invariants, cost that grows faster than the data with
   the bound that is assumed, and why an obvious simpler way was not taken. An exported function
   gets a doc comment only when there is such a thing to say.
6. The spec template asks under **Behaviour** for inputs, outputs and upper bounds, has a new
   section **Data** (what is stored and how it is accessed, or why nothing is), and asks under
   **Algorithm** for growth of cost, invariants, where the work runs, and pseudocode where rule 4
   asks for it.
7. `gate` refuses a feature whose spec has an empty **Data** section, for specs of issue 136 and
   later, counted by the number in the file name, and a spec whose `issue` differs from that
   number. Older specs stay as they are.
8. Lint refuses a function with a cognitive complexity above 15.
9. CI refuses a change that brings the line or function coverage of `functions/api` below 90
   percent.

## Design

Nothing visible changes in an app. The new docs page is plain text and tables in the existing
docs layout.

## Data

Nothing is stored. The only input is the text of a spec, which `gate` already reads.

## Algorithm

Three pull requests, each on its own:

1. **Rules.** The docs page, its entry in `meta.json` and the app map, the template, the line in
   `AGENTS.md`, two sentences in `.github/review/rules.md` (limits, data structure and place of
   work) and the `gate` check. `gate` requires `Data` when the number in the
   file name is 136 or more, and refuses such a spec when its `issue` says something else.
2. **Complexity.** Turn on `complexity/noExcessiveCognitiveComplexity` in `biome.json`. `apps` and
   `packages` pass today. `scripts` has ten functions above the limit: they get an override that
   turns the rule off, then are split in the same or a following pull request, and the override is
   removed.
3. **Rust coverage.** First add tests for `routes.rs` and `db.rs` until the function is above 90
   percent. Then CI runs the tests through `cargo llvm-cov` in place of `cargo test`, with
   `--fail-under-lines 90 --fail-under-functions 90 --ignore-filename-regex 'main\.rs'`.
   `main.rs`, the adapter to the Appwrite runtime, is left out: without it, coverage today is 84
   percent of the lines.

Alternatives considered:

- **Everything heavy on the server:** simpler, but the app must work offline.
- **Pseudocode for every feature:** repeats simple code and goes stale.
- **A complexity limit in Rust too:** Clippy's `cognitive_complexity` is in its `restriction`
  group and does not measure what its name says, so reviewers judge Rust.
- **Tarpaulin for coverage:** works from its own instrumentation on Linux first, while
  `cargo-llvm-cov` uses the coverage built into the Rust compiler and runs on all three desktop
  systems.

## Abstraction

No new package, folder or library. One new tool in CI: `cargo-llvm-cov` 0.9.4 (Apache-2.0 or
MIT), installed by `.github/scripts/install-tool.sh` with a fixed version and checksum, with the
toolchain's `llvm-tools-preview` component.

## Security

The new tool is a release binary checked against its checksum, like the other check tools, and runs
in a job without secrets. Nothing of an app's data, access or network changes.

## Performance

No cost while an app runs. The function job compiles with instrumentation instead of without it,
so it takes about as long as before plus the installation of one binary. Upkeep: raising the
version and checksum of one tool now and then.

## Verification

1 to 6: review of the page, `AGENTS.md` and the template. 7: `scripts/test/gate.test.ts`, a new
spec without `Data` or with another `issue` than its file name is refused, an older one passes. 8: `bun run lint`. 9: the function job in
CI.

## Way back

Revert the pull requests. No data and no released app depends on any of this.
