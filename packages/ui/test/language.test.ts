import { afterEach, describe, expect, test } from "bun:test";
import { readLanguage, saveLanguage } from "../src/language.ts";

const names = ["localStorage", "document", "location"] as const;
const originals = names.map((name) => Object.getOwnPropertyDescriptor(globalThis, name));
const define = (name: string, value: unknown) =>
  Object.defineProperty(globalThis, name, { value, configurable: true });

/** Stands in for the few browser objects the choice is kept in. */
function fakeBrowser({ blocked = false, protocol = "https:" } = {}) {
  const stored = new Map<string, string>();
  const written: string[] = [];
  let cookie = "";
  const refuse = () => {
    throw new Error("Storage is blocked");
  };
  define("localStorage", {
    getItem: blocked ? refuse : (key: string) => stored.get(key) ?? null,
    setItem: blocked ? refuse : (key: string, value: string) => stored.set(key, value),
  });
  define("document", {
    get cookie() {
      return cookie;
    },
    set cookie(value: string) {
      written.push(value);
      cookie = value.split(";")[0] ?? "";
    },
  });
  define("location", { protocol });
  return { stored, written };
}

afterEach(() => {
  names.forEach((name, index) => {
    const original = originals[index];
    if (original) Object.defineProperty(globalThis, name, original);
    else Reflect.deleteProperty(globalThis, name);
  });
});

describe("the chosen language", () => {
  test("is kept in storage and in a cookie the server reads", () => {
    const { stored, written } = fakeBrowser();
    expect(readLanguage()).toBeUndefined();
    saveLanguage("he");
    expect(stored.get("lang")).toBe("he");
    expect(written).toEqual(["lang=he; path=/; max-age=34560000; samesite=lax; secure"]);
    expect(readLanguage()).toBe("he");
  });

  test("survives blocked storage through the cookie", () => {
    fakeBrowser({ blocked: true });
    expect(readLanguage()).toBeUndefined();
    saveLanguage("de");
    expect(readLanguage()).toBe("de");
  });

  test("works on a plain connection during development", () => {
    const { written } = fakeBrowser({ protocol: "http:" });
    saveLanguage("de");
    expect(written[0]).not.toContain("secure");
  });
});
