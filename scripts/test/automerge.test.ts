import { describe, expect, test } from "bun:test";
import { type Candidate, protectedFiles, refusals } from "../lib/automerge.ts";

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
  ...change,
});

describe("auto merge", () => {
  test("lets a clean agent pull request through", () => {
    expect(refusals(candidate())).toEqual([]);
  });

  test("keeps rules, migrations and existing tests for people", () => {
    const guarded = [
      file(".github/workflows/ci.yml"),
      file("AGENTS.md"),
      file("CLAUDE.md"),
      file("appwrite/migrations/0002_x.sql", "added"),
      file("scripts/lib/automerge.ts"),
      file("scripts/appwrite-deploy.ts"),
      file("appwrite.review.json", "added"),
      file("apps/app/playwright.config.ts"),
      file("packages/core/test/core.test.ts"),
      file("functions/api/tests.rs"),
      file("apps/app/e2e/app.spec.ts", "removed"),
      { filename: "docs.md", status: "renamed", previousFilename: "VALUES.md" },
    ];
    expect(protectedFiles(guarded)).toHaveLength(guarded.length);
    expect(protectedFiles([file("apps/app/e2e/new.spec.ts", "added"), file("README.md")])).toEqual(
      [],
    );
  });

  test("gives every reason", () => {
    const reasons = refusals(
      candidate({
        base: "main",
        sameRepository: false,
        branch: "feature",
        draft: true,
        labels: ["hold"],
        files: [file("CLAUDE.md")],
        checks: new Map([["approval", "failure"]]),
        statuses: new Map(),
        changesRequested: true,
        devIsRed: true,
      }),
    );
    expect(reasons).toHaveLength(11);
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
