import { describe, expect, test } from "bun:test";
import type { Review } from "../lib/review.ts";
import { freeServices, inTurn, probe, withoutSecrets } from "../lib/reviewers.ts";

const ACCOUNT = "0123456789abcdef0123456789abcdef";
const all = {
  GROQ_API_KEY: "g",
  OPENROUTER_API_KEY: "o",
  NVIDIA_API_KEY: "n",
  CLOUDFLARE_API_TOKEN: "c",
  CLOUDFLARE_ACCOUNT_ID: ACCOUNT,
};
const names = (env: Record<string, string>) => freeServices(env).map((service) => service.name);
const requests = (env: Record<string, string>) =>
  freeServices(env).map((service) => service.request());

describe("free reviewers", () => {
  test("sets up the free reviewers in their order", () => {
    expect(names(all)).toEqual(["Groq", "OpenRouter", "NVIDIA", "Cloudflare"]);
    expect(names({})).toEqual([]);
    // Without its key, or half of it, a reviewer is left out.
    expect(names({ OPENROUTER_API_KEY: "o", CLOUDFLARE_API_TOKEN: "c" })).toEqual(["OpenRouter"]);
    expect(names({ CLOUDFLARE_ACCOUNT_ID: ACCOUNT, NVIDIA_API_KEY: "n" })).toEqual(["NVIDIA"]);
    expect(freeServices(all).map((service) => service.key)).toEqual(["g", "o", "n", "c"]);
  });

  test("gives each a model of its own, and sends only what the service understands", () => {
    const asked = requests(all);
    expect(new Set(asked.map((request) => request.model)).size).toBe(4);
    const [groq, openRouter, nvidia, cloudflare] = asked;
    expect(groq?.url).toContain("api.groq.com");
    expect(openRouter?.body.models).toContain(openRouter?.model);
    expect(nvidia?.url).toBe("https://integrate.api.nvidia.com/v1/chat/completions");
    expect(nvidia?.body).toEqual({ model: nvidia?.model, max_tokens: 16_000 });
    expect(cloudflare?.url).toBe(
      `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/ai/v1/chat/completions`,
    );
    expect(cloudflare?.body).not.toHaveProperty("response_format");
  });

  test("lets a variable pick every model", () => {
    const chosen = requests({
      ...all,
      GROQ_MODEL: "a",
      OPENROUTER_MODELS: "b:free",
      NVIDIA_MODEL: "c",
      CLOUDFLARE_MODEL: "d",
    });
    expect(chosen.map((request) => request.model)).toEqual(["a", "b:free", "c", "d"]);
  });

  test("says which setting cannot work", () => {
    const [openRouter] = freeServices({ OPENROUTER_API_KEY: "o", OPENROUTER_MODELS: "paid/one" });
    expect(() => openRouter?.request()).toThrow("no free model");
    const [cloudflare] = freeServices({
      CLOUDFLARE_API_TOKEN: "c",
      CLOUDFLARE_ACCOUNT_ID: "a-token-pasted-here",
    });
    expect(() => cloudflare?.request()).toThrow("CLOUDFLARE_ACCOUNT_ID is not an account id");
  });

  test("hides keys and the account in what the comment shows", () => {
    const env = { NVIDIA_API_KEY: "key-123", CLOUDFLARE_ACCOUNT_ID: ACCOUNT };
    const text = `no access for key-123 at /accounts/${ACCOUNT}/ai, key-123 again`;
    expect(withoutSecrets(text, env)).toBe("no access for … at /accounts/…/ai, … again");
    expect(withoutSecrets("nothing here", {})).toBe("nothing here");
  });
});

describe("asking in turn", () => {
  /** Reviewers by name; those listed in `silent` give no verdict. */
  async function ask(reviewers: string[], silent: string[]) {
    const asked: string[] = [];
    const reviews = await inTurn(reviewers, 2, async (name): Promise<Review> => {
      asked.push(name);
      const verdict = { verdict: "PASS", summary: "", findings: [] } as const;
      return { reviewer: name, verdict: silent.includes(name) ? null : verdict };
    });
    expect(reviews.map((review) => review.reviewer)).toEqual(asked);
    return asked;
  }

  test("asks a reserve for each reviewer that gives no verdict", async () => {
    const four = ["a", "b", "c", "d"];
    expect(await ask(four, [])).toEqual(["a", "b"]);
    expect(await ask(four, ["b"])).toEqual(["a", "b", "c"]);
    expect(await ask(four, ["a", "b"])).toEqual(["a", "b", "c", "d"]);
    expect(await ask(four, ["a", "c"])).toEqual(["a", "b", "c", "d"]);
    expect(await ask(four, four)).toEqual(four);
    expect(await ask(["a"], [])).toEqual(["a"]);
    expect(await ask([], [])).toEqual([]);
  });
});

describe("probe", () => {
  test("asks every reviewer that is set up and says who answers, without keys", async () => {
    const env = { GROQ_API_KEY: "key-g", NVIDIA_API_KEY: "key-n" };
    const report = await probe(env, async (service) => {
      if (service.name === "NVIDIA") throw new Error(`refused ${service.key}`);
      return "(model) fine";
    });
    expect(report).toEqual({
      passed: false,
      lines: ["Groq answers: (model) fine", "NVIDIA does not answer: refused …"],
    });
    expect((await probe({ GROQ_API_KEY: "g" }, async () => "ok")).passed).toBe(true);
    expect(await probe({}, async () => "ok")).toEqual({
      passed: false,
      lines: ["No free reviewer is set up"],
    });
  });
});
