import { describe, expect, test } from "bun:test";
import {
  ACTIVITY_PAGE,
  APPROVAL_LABEL,
  approver,
  type Candidate,
  changesRequested,
  liveState,
  newOrApprovedSpecs,
  protectedFiles,
  queueStatus,
  refusals,
  refusedByGitHub,
  withLabels,
  worthALook,
} from "../lib/automerge.ts";

const file = (filename: string, status = "modified") => ({ filename, status });

const candidate = (change: Partial<Candidate> = {}): Candidate => ({
  base: "dev",
  sameRepository: true,
  branch: "claude/search",
  author: "someone",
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
  majorUpdates: [],
  changedScripts: [],
  newOrApprovedSpecs: [],
  approvedBy: null,
  switchedOff: false,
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

  test("keeps the list of what belongs together and the licence terms for people", () => {
    const pages = ["what-belongs-together", "licence"].map((page) =>
      file(`apps/website/content/docs/${page}.mdx`),
    );
    expect(protectedFiles(pages)).toHaveLength(pages.length);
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

  test("merges small updates of Dependabot by itself, but no major ones", () => {
    const update = candidate({
      branch: "dependabot/bun/react-19.1.0",
      author: "dependabot[bot]",
      title: "build(deps): Bump react",
      files: [file("apps/app/package.json"), file("bun.lock")],
    });
    expect(refusals(update)).toEqual([]);
    const majorUpdates = ["react (apps/app/package.json)"];
    expect(refusals({ ...update, majorUpdates })).toEqual([
      "major updates: react (apps/app/package.json)",
    ]);
    // Only Dependabot's own branches, and only Dependabot's updates are held for their version.
    expect(refusals({ ...update, author: "someone" })).toEqual([
      "not a branch of an agent or of Dependabot",
    ]);
    expect(refusals(candidate({ majorUpdates }))).toEqual([]);
  });

  test("lets a person's approval through what only a person may decide", () => {
    const asks = candidate({
      sameRepository: false,
      branch: "feature",
      labels: [APPROVAL_LABEL, "needs: human"],
      files: [file(".github/workflows/ci.yml")],
      newOrApprovedSpecs: ["specs/0001-x.md"],
      switchedOff: true,
    });
    expect(refusals({ ...asks, approvedBy: "owner" })).toEqual([]);
    // Nothing that shows the change is not ready.
    expect(
      refusals({
        ...asks,
        approvedBy: "owner",
        draft: true,
        labels: [APPROVAL_LABEL, "hold"],
        checks: new Map([["approval", "success"]]),
        statuses: new Map([["ai-consensus", "failure"]]),
        changesRequested: true,
        devIsRed: true,
      }),
    ).toHaveLength(6);
  });

  test("says when an approval no longer counts, and nothing when none is needed", () => {
    const labels = [APPROVAL_LABEL];
    expect(refusals(candidate({ labels }))).toEqual([]);
    expect(refusals(candidate({ labels, switchedOff: true }))).toEqual([
      '"merge: approved" does not count: an admin adds it after the last push',
      "AUTO_MERGE is off",
    ]);
  });

  test("lets only repairs onto a red dev, and translations only change messages", () => {
    expect(refusals(candidate({ devIsRed: true, title: "fix(app): sync" }))).toEqual([]);
    expect(refusals(candidate({ devIsRed: true, title: 'Revert "feat: sync"' }))).toEqual([]);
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

describe("package scripts", () => {
  test("leaves a change of what the checks run to a person", () => {
    const reasons = refusals(candidate({ changedScripts: ["package.json"] }));
    expect(reasons).toContain("changes package scripts: package.json");
  });
});

describe("an approval", () => {
  const at = (minute: number) => `2026-01-01T10:${String(minute).padStart(2, "0")}:00Z`;
  const labeled = (minute: number, type = "User", name = APPROVAL_LABEL) => ({
    event: "labeled",
    created_at: at(minute),
    label: { name },
    actor: { login: "owner", type },
  });
  const push = (after: string, minute: number, login: string | null = "agent") => ({
    after,
    timestamp: at(minute),
    actor: login === null ? null : { login },
  });
  const pushes = [push("head", 1)];

  test("counts when a person gave it after the last push", () => {
    expect(approver([labeled(2)], pushes, "head")).toBe("owner");
    expect(approver([labeled(0), labeled(2)], pushes, "head")).toBe("owner");
  });

  test("does not count from a bot, under another label or for an unknown commit", () => {
    expect(approver([], pushes, "head")).toBeNull();
    expect(approver([labeled(2, "Bot")], pushes, "head")).toBeNull();
    expect(approver([labeled(2, "User", "hold")], pushes, "head")).toBeNull();
    expect(approver([labeled(2)], pushes, "other")).toBeNull();
  });

  test("survives the queue's own update and nothing else", () => {
    const update = [push("merged", 5, "mergify[bot]"), ...pushes];
    expect(approver([labeled(2)], update, "merged")).toBe("owner");
    for (const login of ["agent", null]) {
      expect(approver([labeled(2)], [push("new", 5, login), ...update], "new")).toBeNull();
    }
    expect(approver([labeled(0)], update, "merged")).toBeNull();
  });

  test("does not count when a push may have followed it unseen", () => {
    // The same second: which came first cannot be told.
    expect(approver([labeled(2)], [push("new", 2), ...pushes], "new")).toBeNull();
    const many = Array.from({ length: ACTIVITY_PAGE }, () => push("merged", 5, "mergify[bot]"));
    expect(approver([labeled(2)], many, "merged")).toBeNull();
    expect(approver([labeled(2)], [...many.slice(1), ...pushes], "merged")).toBe("owner");
  });

  test("is taken back with its label, also while a run judges", () => {
    const judged = candidate({
      labels: [APPROVAL_LABEL],
      approvedBy: "owner",
      files: [file("scripts/board.ts")],
    });
    expect(refusals(withLabels(judged, [APPROVAL_LABEL]))).toEqual([]);
    expect(refusals(withLabels(judged, []))).not.toEqual([]);
    expect(refusals(withLabels(judged, [APPROVAL_LABEL, "hold"]))).not.toEqual([]);
  });
});

describe("what decides a merge from outside", () => {
  test("takes the live tests only from GitHub Actions", () => {
    const status = (state: string, login: string, context = "live-tests") => ({
      context,
      state,
      description: null,
      creator: { login },
    });
    const faked = [status("success", "someone"), status("failure", "github-actions[bot]")];
    expect(liveState(faked)).toBe("failure");
    expect(liveState([status("success", "github-actions[bot]", "gate")])).toBeUndefined();
  });

  test("tells a refusal of GitHub from a lost answer", () => {
    expect(refusedByGitHub("gh api: gh: Head branch was modified (HTTP 409)")).toBe(true);
    expect(refusedByGitHub("gh api: gh: Bad Gateway (HTTP 502)")).toBe(false);
    expect(refusedByGitHub("gh api: connection reset by peer")).toBe(false);
  });
});

describe("what the queue is told", () => {
  test("lets a ready commit through and names who approved it", () => {
    expect(queueStatus(candidate())).toEqual({
      state: "success",
      description: "The queue may merge this",
    });
    expect(queueStatus(candidate({ approvedBy: "owner" })).description).toBe(
      "The queue may merge this, approved by owner",
    );
  });

  test("waits, and asks for a person only when nothing else is missing", () => {
    expect(queueStatus(candidate({ statuses: new Map() }))).toEqual({
      state: "pending",
      description: "Waits: no AI consensus",
    });
    expect(queueStatus(candidate({ branch: "feature" }))).toEqual({
      state: "pending",
      description: 'Add "merge: approved" to merge: not a branch of an agent or of Dependabot',
    });
    const many = Array.from({ length: 20 }, (_, i) => file(`scripts/${i}.ts`));
    const long = queueStatus(candidate({ files: many })).description;
    // GitHub takes 140 characters, and a trailing space would look like a change on every run.
    expect(long.length).toBeLessThanOrEqual(140);
    expect(long).toBe(long.trimEnd());
  });
});
