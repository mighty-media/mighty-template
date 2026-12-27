import { describe, expect, test } from "bun:test";
import {
  type Candidate,
  changesRequested,
  newOrApprovedSpecs,
  protectedFiles,
  refusals,
  worthALook,
} from "../lib/automerge.ts";

const file = (filename: string, status = "modified") => ({ filename, status });

const candidate = (change: Partial<Candidate> = {}): Candidate => ({
  base: "dev",
  sameRepository: true,
  branch: "claude/search",
  draft: false,
  title: "feat: search",
  labels: [],
  files: [file("packages/core/src/note.ts"), file("packages/core/test/search.test.ts", "added")],
  checks: new Map([
    ["approval", "success"],
    ["gate", "success"],
  ]),
  statuses: new Map([["ai-consensus", "success"]]),
  changesRequested: false,
  devIsRed: false,
  newDependencies: [],
  newOrApprovedSpecs: [],
  ...change,
});

describe("auto merge", () => {
  test("lets a clean agent pull request through", () => {
    expect(refusals(candidate())).toEqual([]);
  });

  test("leaves a spec to a person unless it is a draft before and after", async () => {
    const spec = (status: string) => `---\n\nissue: 1\nstatus: ${status}\n---\n\n# Spec\n`;
    const approved = spec("approved");
    const draft = spec("draft");
    const onDev: Record<string, string> = {
      "specs/0001-edited.md": approved,
      "specs/0002-approval.md": draft,
      "specs/0003-downgraded.md": approved,
      "specs/0004-removed.md": approved,
      "specs/0006-moved.md": approved,
      "specs/0007-draft.md": draft,
      "specs/0008-dropped-draft.md": draft,
    };
    const proposed: Record<string, string> = {
      "specs/0001-edited.md": approved,
      "specs/0002-approval.md": approved,
      "specs/0003-downgraded.md": draft,
      "specs/0005-new-draft.md": draft,
      "specs/0007-draft.md": draft,
    };
    const specs = await newOrApprovedSpecs(
      [
        file("specs/0001-edited.md"),
        file("specs/0002-approval.md"),
        file("specs/0003-downgraded.md"),
        file("specs/0004-removed.md", "removed"),
        file("specs/0005-new-draft.md", "added"),
        { filename: "docs/0006.md", status: "renamed", previousFilename: "specs/0006-moved.md" },
        file("specs/0007-draft.md"),
        file("specs/0008-dropped-draft.md", "removed"),
        file("specs/README.md"),
        file("packages/core/src/note.ts", "added"),
      ],
      async (path) => onDev[path] ?? null,
      async (path) => proposed[path] ?? null,
    );
    expect(specs).toEqual([
      "specs/0001-edited.md",
      "specs/0002-approval.md",
      "specs/0003-downgraded.md",
      "specs/0004-removed.md",
      "specs/0005-new-draft.md",
      "docs/0006.md",
    ]);
    expect(refusals(candidate({ newOrApprovedSpecs: specs }))).toEqual([
      `new or approved specs: ${specs.join(", ")}`,
    ]);
  });

  test("keeps the foundation for people", () => {
    const guarded = [
      file(".github/workflows/ci.yml"),
      file("scripts/lib/automerge.ts"),
      file("scripts/appwrite-deploy.ts"),
      file("bunfig.toml"),
      file("biome.json"),
      file("deploy/compose.yml"),
      file("AGENTS.md"),
      file("VALUES.md"),
      { filename: "docs.md", status: "renamed", previousFilename: ".github/x.yml" },
    ];
    expect(protectedFiles(guarded)).toHaveLength(guarded.length);
    expect(protectedFiles([file("README.md"), file("packages/core/test/core.test.ts")])).toEqual(
      [],
    );
  });

  test("keeps the structure for people", () => {
    const moved = [
      file("packages/search/package.json", "added"),
      file("services/mail/main.py", "added"),
      file("vite.config.ts", "added"),
      file("packages/three/package.json", "removed"),
    ];
    expect(protectedFiles(moved)).toHaveLength(moved.length);
    const work = [
      file("apps/app/src/features/search.tsx", "added"),
      file("appwrite/migrations/0002_search.sql", "added"),
      file("specs/0002-search.md", "added"),
      file("packages/core/package.json"),
    ];
    expect(protectedFiles(work)).toEqual([]);
  });

  test("leaves a rewritten migration to a person, not a new one", () => {
    const old = "appwrite/migrations/0001_notes.sql";
    for (const status of ["modified", "removed"]) {
      expect(refusals(candidate({ files: [file(old, status)] }))).toEqual([
        `rewrites migrations: ${old}`,
      ]);
    }
    const added = file("appwrite/migrations/0002_search.sql", "added");
    expect(refusals(candidate({ files: [added] }))).toEqual([]);
  });

  test("names rules, migrations and changed tests for a closer look", () => {
    const risky = [
      file("AGENTS.md"),
      file("CLAUDE.md"),
      file("appwrite/migrations/0002_x.sql", "added"),
      file("scripts/appwrite-deploy.ts"),
      file("apps/app/playwright.config.ts"),
      file("packages/core/test/core.test.ts"),
      file("functions/api/tests.rs"),
      file("apps/app/e2e/app.spec.ts", "removed"),
      { filename: "docs.md", status: "renamed", previousFilename: "VALUES.md" },
    ];
    expect(worthALook(risky)).toHaveLength(risky.length);
    expect(worthALook([file("apps/app/e2e/new.spec.ts", "added"), file("README.md")])).toEqual([]);
  });

  test("gives every reason", () => {
    const reasons = refusals(
      candidate({
        base: "main",
        sameRepository: false,
        branch: "feature",
        draft: true,
        labels: ["hold"],
        files: [file(".github/workflows/ci.yml")],
        checks: new Map([["approval", "failure"]]),
        statuses: new Map(),
        changesRequested: true,
        devIsRed: true,
        newDependencies: ["left-pad (package.json)"],
      }),
    );
    expect(reasons).toHaveLength(12);
  });

  test("lets only repairs onto a red dev, and translations only change messages", () => {
    expect(refusals(candidate({ devIsRed: true, title: "fix(app): sync" }))).toEqual([]);
    expect(refusals(candidate({ devIsRed: true }))).toHaveLength(1);
    const translation = candidate({ branch: "translations", files: [file("messages/de.json")] });
    expect(refusals(translation)).toEqual([]);
    expect(refusals({ ...translation, files: [file("apps/app/src/x.ts")] })).toEqual([
      "translations may only change messages/",
    ]);
  });
});

test("only a person's latest request for changes holds a merge back", () => {
  const review = (login: string, state: string, type = "User") => ({
    state,
    user: { login, type },
  });
  expect(changesRequested([review("bot", "CHANGES_REQUESTED", "Bot")])).toBe(false);
  expect(changesRequested([review("ann", "CHANGES_REQUESTED")])).toBe(true);
  const later = [review("ann", "CHANGES_REQUESTED"), review("ann", "APPROVED")];
  expect(changesRequested([...later, review("ann", "COMMENTED")])).toBe(false);
  expect(changesRequested([{ state: "CHANGES_REQUESTED", user: null }])).toBe(true);
});
