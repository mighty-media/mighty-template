import { describe, expect, test } from "bun:test";
import {
  consensus,
  discussionPrompt,
  fitDiff,
  isSensitive,
  needsDiscussion,
  overruler,
  parseVerdict,
  type Review,
  renderComment,
  splitDiff,
  systemPrompt,
  userPrompt,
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
    expect(isSensitive(["apps/app/src/x.ts"])).toBe(false);
    expect(isSensitive([".github/workflows/ci.yml"])).toBe(true);
  });

  test("marks releases and untrusted content", () => {
    expect(systemPrompt("rules", "main")).toContain("releases to production");
    expect(systemPrompt("rules", "dev")).not.toContain("releases to production");
    expect(systemPrompt("rules", "dev")).toContain("verify in the diff itself");
    const pull = { title: "t", body: "b", base: "dev", diff: "d", omitted: ["x.svg"] };
    expect(userPrompt(pull)).toContain("Not shown (generated, binary or too large): x.svg");
    expect(discussionPrompt(pull, ok, [block, failed])).toContain('B: {"verdict":"BLOCK"');
  });

  test("renders a comment that cannot mention people or hide text", () => {
    const comment = renderComment([pass, block], [pass, pass, failed], ["note"]);
    expect(comment).toStartWith("<!-- ai-review -->");
    expect(comment).toContain("## AI review: ✅ pass");
    expect(comment).toContain("First opinions");
    expect(comment).not.toContain("@maintainer");
    expect(comment).not.toContain("<!-- this");
    const same = [block];
    expect(renderComment(same, same, [])).not.toContain("First opinions");
    expect(renderComment([failed], [failed], [])).toContain("⚠️ no review");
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
