import { describe, expect, test } from "bun:test";
import { fileURLToPath } from "node:url";
import { repositoryFromRemote, rewrites, slugify, validate } from "../identity.ts";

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

  test("no docs page of a new app links to the template's repository", async () => {
    const files = rewrites(validate({ ...identity, repository: "me/app" }), "#000000");
    for (const name of new Bun.Glob("apps/website/content/docs/**/*.mdx").scanSync(root)) {
      const text = await Bun.file(`${root}${name}`).text();
      expect(files[name]?.(text) ?? text).not.toContain("mighty-media/mighty-template");
    }
  });

  test("reads the repository from a GitHub remote", () => {
    for (const url of ["https://github.com/Me/My.App.git", "git@github.com:Me/My.App.git\n"]) {
      expect(repositoryFromRemote(url)).toBe("Me/My.App");
    }
    expect(repositoryFromRemote("https://example.com/me/app.git")).toBeUndefined();
    expect(repositoryFromRemote("")).toBeUndefined();
  });

  test("a new app runs its own images under its own project name", async () => {
    const compose = await Bun.file(`${root}deploy/compose.yml`).text();
    const own = validate({ ...identity, repository: "Me/My.App" });
    const after = rewrites(own, "#000000")["deploy/compose.yml"]?.(compose) ?? "";
    expect(after).toContain("ghcr.io/me/my.app}-app");
    expect(after).toContain(":-my-app}-database");
    expect(after).not.toContain("mighty-template}");
    expect(after).not.toContain("mighty-media");
    expect(validate(identity).repository).toBe("{{github-owner}}/my-app");
  });

  test("a new app has its own support portal and asks for none of our donations", async () => {
    const files = rewrites(validate(identity), "#000000");
    const after = async (path: string) =>
      files[path]?.(await Bun.file(`${root}${path}`).text()) ?? "";
    for (const path of [
      "README.md",
      "apps/website/content/docs/contributing.mdx",
      ".github/ISSUE_TEMPLATE/config.yml",
    ]) {
      const text = await after(path);
      expect(text).toContain("https://support.myapp.com");
      expect(text).not.toContain("support.example.com");
    }
    expect(await after("README.md")).not.toContain("Support the project");
    expect(await after("README.md")).not.toContain("mighty-media/mighty-template");
    expect(await after("README.md")).toContain("github.com/{{github-owner}}/my-app/");
    expect(await after("README.md")).not.toContain("ko-fi");
    expect(await after(".github/FUNDING.yml")).not.toContain("blessed49");
  });
});
