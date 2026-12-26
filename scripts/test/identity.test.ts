import { describe, expect, test } from "bun:test";
import { fileURLToPath } from "node:url";
import { rewrites, slugify, validate } from "../identity.ts";

const identity = {
  name: "My App",
  identifier: "com.company.myapp",
  domain: "myapp.com",
  color: "#2F6FED",
};
const root = fileURLToPath(new URL("../..", import.meta.url));

describe("new-app", () => {
  test("validates every value", () => {
    expect(validate(identity).color).toBe("#2f6fed");
    for (const key of ["name", "identifier", "domain", "color"] as const) {
      expect(() => validate({ ...identity, [key]: "!" })).toThrow(`--${key}`);
    }
    expect(() => validate({})).toThrow();
  });

  test("slugs", () => {
    expect(slugify("Über App 2")).toBe("uber-app-2");
    expect(slugify("שלום")).toBe("app");
  });

  test("rewrites every file that carries the identity", async () => {
    const { brandColor } = await Bun.file(`${root}app.config.json`).json();
    for (const [path, rewrite] of Object.entries(rewrites(validate(identity), brandColor))) {
      const before = await Bun.file(`${root}${path}`).text();
      const after = rewrite(before);
      expect(after).not.toBe(before);
      expect(after).not.toContain(brandColor);
    }
  });
});
