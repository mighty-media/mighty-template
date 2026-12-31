import { describe, expect, test } from "bun:test";
import {
  blockedMeanwhile,
  changedKeys,
  consensus,
  decide,
  discussionPrompt,
  englishSources,
  escalation,
  failure,
  fingerprint,
  fitDiff,
  fitSources,
  freeModels,
  isSensitive,
  isTranslation,
  judgePrompt,
  keptVerdict,
  needsClaude,
  needsDiscussion,
  overruler,
  parseVerdict,
  planComment,
  type Review,
  renderComment,
  splitDiff,
  stamped,
  systemPrompt,
  touchedPaths,
  userPrompt,
  waitSeconds,
} from "../lib/review.ts";

const ok = { verdict: "PASS", summary: "ok", findings: [] } as const;
const pass: Review = { reviewer: "A", verdict: ok };
const block: Review = {
  reviewer: "B",
  verdict: {
    verdict: "BLOCK",
    summary: "@maintainer see <!-- this",
    findings: [{ severity: "blocker", file: "a.ts", issue: "bug", suggestion: "fix it" }],
  },
};
const failed: Review = { reviewer: "C", verdict: null, error: "rate limit" };
const sha = "a".repeat(40);

const patch = (file: string, size = 10) =>
  `diff --git a/${file} b/${file}\n--- a/${file}\n+++ b/${file}\n+${"x".repeat(size)}\n`;

describe("verdicts", () => {
  test("reads JSON wrapped in prose and normalises findings", () => {
    const verdict = parseVerdict(
      'Sure:\n```json\n{"verdict":"PASS","summary":"s","findings":[{"severity":"odd","file":"f","issue":"i"}, null]}\n```',
    );
    expect(verdict).toEqual({
      verdict: "PASS",
      summary: "s",
      findings: [{ severity: "note", file: "f", issue: "i" }],
    });
    expect(parseVerdict({ verdict: "BLOCK" })).toEqual({
      verdict: "BLOCK",
      summary: "",
      findings: [],
    });
    expect(() => parseVerdict("no json")).toThrow();
    expect(() => parseVerdict({ verdict: "MAYBE" })).toThrow();
  });

  test("any block blocks, silence is not consent", () => {
    expect(consensus([pass, pass])).toBe("pass");
    expect(consensus([pass, block, failed])).toBe("block");
    expect(consensus([failed])).toBe("none");
    expect(needsDiscussion([pass, block])).toBe(true);
    expect(needsDiscussion([pass, pass])).toBe(false);
    expect(needsDiscussion([block, failed])).toBe(false);
  });
});

describe("diff and prompts", () => {
  test("keeps sensitive files and names what does not fit", () => {
    const diff =
      patch("apps/app/src/big.ts", 500) + patch("functions/api/store.rs", 100) + patch("bun.lock");
    expect(splitDiff(diff).map((part) => part.file)).toEqual([
      "apps/app/src/big.ts",
      "functions/api/store.rs",
      "bun.lock",
    ]);
    const fitted = fitDiff(diff, 300);
    expect(fitted.text).toContain("functions/api/store.rs");
    expect(fitted.omitted).toEqual(["bun.lock", "apps/app/src/big.ts"]);
  });

  test("marks releases and untrusted content", () => {
    expect(systemPrompt("rules", "main")).toContain("releases to production");
    expect(systemPrompt("rules", "dev")).not.toContain("releases to production");
    expect(systemPrompt("rules", "dev")).toContain("verify in the diff itself");
    const pull = { title: "t", body: "b", base: "dev", diff: "d", omitted: ["x.svg"] };
    expect(userPrompt(pull)).toContain("Not shown (generated, binary or too large): x.svg");
    expect(userPrompt(pull)).toContain("Do not claim that anything is missing");
    expect(discussionPrompt(pull, ok, [block, failed])).toContain('B: {"verdict":"BLOCK"');
  });

  test("renders a comment that cannot mention people or hide text", () => {
    const comment = renderComment(sha, "pass", [pass, block], [pass, pass, failed], ["note"]);
    expect(comment).toStartWith("<!-- ai-review -->");
    expect(comment).toContain("## AI review: ✅ pass");
    expect(comment).toContain("First opinions");
    expect(comment).not.toContain("@maintainer");
    expect(comment).not.toContain("<!-- this");
    const same = [block];
    expect(renderComment(sha, "block", same, same, [])).not.toContain("First opinions");
    expect(renderComment(sha, "none", [failed], [failed], [])).toContain("⚠️ no verdict");
  });
});

describe("free reviewers first, Claude when needed", () => {
  const free = (name: string, verdict: "PASS" | "BLOCK"): Review => ({
    reviewer: name,
    verdict: { ...ok, verdict },
  });
  const agreed = [free("Groq", "PASS"), free("OpenRouter", "PASS")];
  const split = [free("Groq", "BLOCK"), free("OpenRouter", "PASS")];
  const claude = (verdict: "PASS" | "BLOCK") => free("Claude", verdict);
  const silent: Review = { reviewer: "Claude", verdict: null, error: "limit" };

  const harmless = {
    base: "dev",
    files: ["apps/app/src/routes/settings.tsx", "CONTRIBUTING.md"],
    free: agreed,
    always: false,
  };

  test("lets the free reviewers settle a harmless change", () => {
    expect(escalation(harmless)).toEqual([]);
    const both = [free("Groq", "BLOCK"), free("OpenRouter", "BLOCK")];
    expect(escalation({ ...harmless, free: both })).toEqual([]);
  });

  test("calls Claude for a disagreement or too few verdicts", () => {
    expect(escalation({ ...harmless, free: split })).toEqual(["the free reviewers disagree"]);
    const missing: Review = { reviewer: "Groq", verdict: null };
    const few = ["there are not two free verdicts"];
    expect(escalation({ ...harmless, free: [missing, agreed[1] as Review] })).toEqual(few);
    expect(escalation({ ...harmless, free: [] })).toEqual(few);
    // A silent one is no reason once two others answered.
    expect(escalation({ ...harmless, free: [missing, ...agreed] })).toEqual([]);
    expect(escalation({ ...harmless, always: true })).toEqual(["`REVIEW_CLAUDE` is `always`"]);
  });

  test("calls Claude for releases and sensitive changes, and names them", () => {
    expect(escalation({ ...harmless, base: "main" })).toEqual(["it releases to `main`"]);
    const files = ["functions/api/a.rs", "package.json", "deploy/b", "scripts/c.ts", "x.ts"];
    expect(escalation({ ...harmless, files })).toEqual([
      "it changes `functions/api/a.rs`, `package.json`, `deploy/b` and 1 more",
    ]);
  });

  test("needs Claude's verdict for releases, sensitive changes and on request", () => {
    expect(needsClaude(harmless)).toBe(false);
    expect(needsClaude({ ...harmless, base: "main" })).toBe(true);
    expect(needsClaude({ ...harmless, files: ["appwrite/migrations/1.sql"] })).toBe(true);
    expect(needsClaude({ ...harmless, always: true })).toBe(true);
  });

  test("cannot be broken out of with a file name", () => {
    const [reason] = escalation({ ...harmless, files: ["functions/`@everyone`\n.rs"] });
    expect(reason).toBe("it changes `functions/@\u200beveryone.rs`");
  });

  test("counts as sensitive what serves, stores, allows or brings libraries", () => {
    const sensitive = [
      ".github/workflows/ci.yml",
      "AGENTS.md",
      "apps/app/src-tauri/capabilities/default.json",
      "apps/website/content/docs/privacy.mdx",
      "packages/data/src/remote.ts",
      "packages/platform/src/index.ts",
      "packages/ui/package.json",
      "functions/api/Cargo.toml",
      "bun.lock",
      "functions/api/Cargo.lock",
    ];
    expect(sensitive.filter(isSensitive)).toEqual(sensitive);
    expect(["apps/app/src/x.ts", "packages/ui/src/button.tsx"].filter(isSensitive)).toEqual([]);
  });

  test("sees both names of a renamed file, and quoted names in a diff", () => {
    const renamed = { filename: "apps/x.rs", previous_filename: "functions/x.rs" };
    expect(touchedPaths([{ filename: "a.ts" }, renamed])).toEqual([
      "a.ts",
      "apps/x.rs",
      "functions/x.rs",
    ]);
    const quoted = 'diff --git "a/functions/\\303\\244.rs" "b/functions/\\303\\244.rs"\n+x\n';
    expect(splitDiff(quoted)[0]?.file).toBe("functions/\\303\\244.rs");
  });

  test("lets Claude decide", () => {
    expect(decide(split, claude("PASS"), false)).toBe("pass");
    expect(decide(agreed, claude("BLOCK"), true)).toBe("block");
    expect(decide(split, undefined, false)).toBe("block");
    expect(decide(agreed, undefined, true)).toBe("pass");
    // Asked but silent: a release or sensitive change waits, elsewhere the blocks stand.
    expect(decide(agreed, silent, true)).toBe("none");
    expect(decide(split, silent, false)).toBe("block");
    const comment = renderComment(sha, "pass", split, split, [], claude("PASS"));
    expect(comment).toContain("## AI review: ✅ pass");
    expect(comment.indexOf("### Claude")).toBeLessThan(comment.indexOf("### Groq"));
  });

  test("passes only with two verdicts", () => {
    const one = [agreed[0] as Review, { reviewer: "OpenRouter", verdict: null }];
    expect(decide(one, undefined, false)).toBe("none");
    expect(decide(one, silent, false)).toBe("none");
    expect(decide(one, claude("PASS"), false)).toBe("pass");
    expect(decide([], claude("PASS"), true)).toBe("none");
    // Where only one reviewer is set up at all, too.
    expect(decide([agreed[0] as Review], undefined, false)).toBe("none");
    // One verdict is enough to block.
    expect(decide([], claude("BLOCK"), true)).toBe("block");
    expect(decide([free("Groq", "BLOCK")], undefined, false)).toBe("block");
  });

  test("lets no late pass hide a block", () => {
    const status = (id: number, state: string, context = "ai-consensus") => ({
      id,
      state,
      context,
    });
    const blocked = [status(2, "failure"), status(1, "success")];
    expect(blockedMeanwhile([], blocked)).toBe(true);
    expect(blockedMeanwhile([status(1, "success")], blocked)).toBe(true);
    // A block that was there at the start is what this run may replace.
    expect(blockedMeanwhile(blocked, blocked)).toBe(false);
    // Also one that a later success already covers, such as this run's own; only the reviewers'.
    expect(blockedMeanwhile([], [status(3, "success"), status(2, "failure")])).toBe(true);
    expect(blockedMeanwhile([], [status(4, "failure", "gate"), status(3, "error")])).toBe(false);
  });

  test("shows Claude the opinions, when there are any", () => {
    const pull = { title: "t", body: "b", base: "dev", diff: "the diff", omitted: [] };
    const prompt = judgePrompt(pull, split);
    expect(prompt).toContain("the diff");
    expect(prompt).toContain('Groq: {"verdict":"BLOCK"');
    expect(prompt).toContain('OpenRouter: {"verdict":"PASS"');
    expect(judgePrompt(pull, [silent])).toBe(userPrompt(pull));
  });

  test("uses only free models, the configured ones first", () => {
    // One busy or closed provider must not silence the reviewer.
    expect(new Set(freeModels().map((model) => model.split("/")[0])).size).toBe(3);
    expect(freeModels("").every((model) => model.endsWith(":free"))).toBe(true);
    expect(freeModels(" a/b:free , c/d , e/f:free")).toEqual(["a/b:free", "e/f:free"]);
    expect(freeModels("c/d")).toEqual([]);
  });
});

describe("a service that refuses", () => {
  const answer = (message: string) => JSON.stringify({ error: { message } });

  test("waits only where the pause it asks for fits", () => {
    expect(waitSeconds(429, "20", 90)).toBe(20);
    expect(waitSeconds(429, null, 90)).toBe(60);
    expect(waitSeconds(429, "600", 90)).toBeNull();
    expect(waitSeconds(413, "20", 90)).toBeNull();
  });

  test("says why, without the identifiers of the account or a key", () => {
    const body = answer("Rate limit reached in organization `org_01abcDEF23` on tokens per day");
    expect(failure("Groq", 429, body)).toBe(
      "Groq answered 429: Rate limit reached in organization `…` on tokens per day",
    );
    expect(failure("OpenRouter", 401, answer("Bad key sk-or-v1-0123456789abcdef"))).toBe(
      "OpenRouter answered 401: Bad key …",
    );
  });

  test("reads the words of Cloudflare errors", () => {
    const cloudflare = JSON.stringify({ success: false, errors: [{ message: "No neurons left" }] });
    expect(failure("Cloudflare", 429, cloudflare)).toBe("Cloudflare answered 429: No neurons left");
  });

  test("names the provider behind OpenRouter and what it said", () => {
    const body = JSON.stringify({
      error: {
        message: "Provider returned error",
        metadata: { provider_name: "Nvidia", raw: "Not found for account user_abc123def" },
      },
    });
    expect(failure("OpenRouter", 404, body)).toBe(
      "OpenRouter answered 404: Provider returned error: Nvidia: Not found for account …",
    );
  });

  test("keeps the reason short, and does without one", () => {
    expect(failure("Groq", 429, answer("x\n".repeat(500))).length).toBeLessThan(350);
    expect(failure("Groq", 502, "<html>Bad gateway</html>")).toBe("Groq answered 502");
    expect(failure("Groq", 500, "null")).toBe("Groq answered 500");
    const nested = JSON.stringify({ error: { message: { code: 1 } } });
    expect(failure("Groq", 400, nested)).toBe("Groq answered 400");
  });
});

describe("override", () => {
  const added = (created_at: string, type = "User", name = "override: ai-review") => ({
    event: "labeled",
    created_at,
    label: { name },
    actor: { login: "maintainer", type },
  });

  const pushed = (at: string, after = "abc") => [{ after, timestamp: at }];

  test("counts only when a person added the label after the commit was pushed", () => {
    const events = [added("2026-12-26T10:00:00Z")];
    const before = pushed("2026-12-26T09:00:00Z");
    expect(overruler(events, before, "abc")).toBe("maintainer");
    expect(overruler(events, pushed("2026-12-26T11:00:00Z"), "abc")).toBeNull();
    expect(overruler(events, before, "def")).toBeNull();
    expect(overruler([added("2026-12-26T10:00:00Z", "Bot")], before, "abc")).toBeNull();
    expect(overruler([added("2026-12-26T10:00:00Z", "User", "hold")], before, "abc")).toBeNull();
  });

  test("looks at the newest label and the newest push of the commit", () => {
    const events = [added("2026-12-26T08:00:00Z"), added("2026-12-26T10:00:00Z")];
    expect(overruler(events, pushed("2026-12-26T09:00:00Z"), "abc")).toBe("maintainer");
    // Pushed back to an earlier commit: the newest push of it decides.
    const again = [...pushed("2026-12-26T11:00:00Z"), ...pushed("2026-12-26T07:00:00Z")];
    expect(overruler(events, again, "abc")).toBeNull();
  });
});

describe("keeping a verdict", () => {
  const diff = `diff --git a/a.ts b/a.ts
index 1111111..2222222 100644
--- a/a.ts
+++ b/a.ts
@@ -1,2 +1,2 @@ function a() {
-  return 1;
+  return 2;
`;
  const asked = { system: "rules", title: "fix: a", body: "why", diff, always: false };
  const print = fingerprint(asked);

  test("ignores what only a change of the base branch moves", () => {
    const moved = diff
      .replace("1111111..2222222", "3333333..4444444")
      .replace("@@ -1,2 +1,2 @@", "@@ -7,2 +7,2 @@");
    expect(fingerprint({ ...asked, diff: moved })).toBe(print);
  });

  test("asks again when anything the reviewers see differs", () => {
    const others = [
      { diff: diff.replace("return 2", "return 3") },
      { diff: diff.replace("function a()", "function b()") },
      { system: "other rules" },
      { title: "feat: a" },
      { body: "" },
      { always: true },
    ];
    for (const other of others) expect(fingerprint({ ...asked, ...other })).not.toBe(print);
  });

  test("tells two versions of a binary file apart", () => {
    const icon = (blob: string) => `diff --git a/i.png b/i.png
index 0000000..${blob} 100644
Binary files /dev/null and b/i.png differ
`;
    const of = (blob: string) => fingerprint({ ...asked, diff: diff + icon(blob) });
    expect(of("1111111")).not.toBe(of("2222222"));
  });

  test("keeps only the newest pass that the pipeline itself wrote for it", () => {
    const status = (change: object = {}) => ({
      context: "ai-consensus",
      state: "success",
      description: stamped("AI reviewers: pass", print),
      creator: { login: "github-actions[bot]" },
      ...change,
    });
    expect(keptVerdict([status({ context: "gate", state: "failure" }), status()], print)).toBe(
      true,
    );
    expect(keptVerdict([], print)).toBe(false);
    expect(keptVerdict([status()], "0000000000000000")).toBe(false);
    expect(keptVerdict([status({ state: "failure" }), status()], print)).toBe(false);
    expect(keptVerdict([status({ creator: { login: "someone" } })], print)).toBe(false);
    expect(keptVerdict([status({ creator: null })], print)).toBe(false);
    expect(keptVerdict([status({ description: null })], print)).toBe(false);
  });
});

describe("translations", () => {
  const pull = { title: "t", body: "", base: "dev", diff: "", omitted: [] };

  test("only the message files of other languages are translations", () => {
    const files = ["messages/de.json", "messages/he.json", "messages/en.json", "docs/de.json"];
    expect(files.filter(isTranslation)).toEqual(["messages/de.json", "messages/he.json"]);
  });

  test("reviewers get the English source of every changed or new key", () => {
    const keys = changedKeys({ a: "Eins", b: "Zwei" }, { a: "Eins", b: "Drei", c: "Vier" });
    expect(keys).toEqual(["b", "c"]);
    // A key that two languages changed comes once; one without English is left out.
    const sources = englishSources([...keys, "b", "toString"], { b: "Two", c: "Four {n}" });
    expect(sources).toEqual(['b: "Two"', 'c: "Four {n}"']);
    expect(userPrompt({ ...pull, english: sources })).toContain(
      '<english_source>\nb: "Two"\nc: "Four {n}"\n</english_source>',
    );
    expect(userPrompt(pull)).not.toContain("english_source");
  });

  test("the sources take only their share of the room", () => {
    expect(fitSources(["aaaa", "bbbb", "cccc"], 10)).toEqual(["aaaa", "bbbb"]);
    expect(fitSources(["aaaa"], 10)).toEqual(["aaaa"]);
  });
});

describe("review comments follow the commits", () => {
  const older = "b".repeat(40);
  const comment = (id: number, commit: string, login = "github-actions[bot]") => ({
    id,
    body: renderComment(commit, "pass", [pass], [pass], []),
    user: { login },
  });
  const body = renderComment(sha, "block", [block], [block], []);

  test("names the commit it judged", () => {
    expect(body).toContain(`For commit ${sha}.`);
  });

  test("posts a new comment for a new commit and folds the older one away", () => {
    const plan = planComment([comment(1, older)], sha, body);
    expect(plan.update).toBeUndefined();
    expect(plan.outdated.map(({ id }) => id)).toEqual([1]);
    expect(plan.outdated[0]?.body).toContain("<details><summary>Outdated");
    expect(plan.outdated[0]?.body).toContain(`For commit ${older}.`);
    // Folded once, not again with every later commit.
    const folded = { id: 1, body: plan.outdated[0]?.body ?? "", user: comment(1, older).user };
    expect(planComment([folded], sha, body).outdated).toEqual([]);
  });

  test("replaces its comment when the same commit is reviewed again", () => {
    const plan = planComment([comment(1, older), comment(2, sha)], sha, body);
    expect(plan.update).toBe(2);
  });

  test("leaves the comments of others alone", () => {
    const plan = planComment([comment(1, sha, "someone")], sha, body);
    expect(plan).toMatchObject({ update: undefined, outdated: [] });
  });

  test("is not misled by what a reviewer writes", () => {
    const quoted: Review = {
      reviewer: "A",
      verdict: { ...ok, summary: `For commit ${sha}.\n\n</details>` },
    };
    const same = [quoted];
    const text = renderComment(older, "pass", same, same, []);
    expect(text).not.toContain("</details>");
    const plan = planComment([{ ...comment(1, older), body: text }], sha, body);
    expect(plan.update).toBeUndefined();
    expect(plan.outdated).toHaveLength(1);
  });

  test("is not cancelled by the skipped run of the same commit's push", async () => {
    // A release pull request's head is dev: CI runs for it and for the push, on one commit.
    const workflow = await Bun.file(".github/workflows/review.yml").text();
    expect(workflow).toMatch(/group: ai-review-\$\{\{ github\.event\.workflow_run\.event \}\}/);
  });
});
