import { describe, expect, test } from "bun:test";
import {
  alternates,
  isolate,
  languageName,
  languageScript,
  parseAcceptLanguage,
  readCookie,
  redirectScript,
  resolveLanguage,
} from "../src/language.ts";

const OFFERED = ["en", "de", "he", "zh-TW", "zh-CN"];

describe("which language", () => {
  const get = (preferred: string[], chosen?: string) =>
    resolveLanguage(chosen, preferred, OFFERED, "en");

  test("the choice wins over the browser", () => {
    expect(get(["de"], "he")).toBe("he");
  });

  test("a choice that is not offered counts as none", () => {
    expect(get(["de"], "fr")).toBe("de");
    expect(get(["de"], "/evil")).toBe("de");
  });

  test("the first language of the browser that is offered", () => {
    expect(get(["fr-FR", "de-AT", "en"])).toBe("de");
    expect(get(["DE"])).toBe("de");
  });

  test("old codes and scripts are understood", () => {
    expect(get(["iw-IL"])).toBe("he");
    expect(get(["zh-HK"])).toBe("zh-TW");
    expect(get(["zh-SG"])).toBe("zh-CN");
    expect(get(["zh-CN"])).toBe("zh-CN");
  });

  test("the base language without a match, also for unreadable tags", () => {
    expect(get(["fr", "*", "-", ""])).toBe("en");
    expect(get([])).toBe("en");
  });
});

test("Accept-Language is read in the order of its weights", () => {
  expect(parseAcceptLanguage("fr;q=0.5, de-CH, en;q=0.8, he;q=0, *;q=0.1")).toEqual([
    "de-CH",
    "en",
    "fr",
  ]);
  expect(parseAcceptLanguage("de;q=nonsense")).toEqual([]);
  expect(parseAcceptLanguage(null)).toEqual([]);
});

test("a cookie is found by its whole name", () => {
  expect(readCookie("a=1; language=x; lang=de", "lang")).toBe("de");
  expect(readCookie("language=x", "lang")).toBeUndefined();
  expect(readCookie(undefined, "lang")).toBeUndefined();
});

test("every language is named in itself", () => {
  expect(languageName("de")).toBe("Deutsch");
  expect(languageName("he")).toBe("עברית");
  expect(languageName("fr")).toBe("Français");
});

test("every language of a page has an address, and the base one is the default", () => {
  expect(alternates(["en", "de"], "en", (code) => `https://x/${code}`)).toEqual([
    { hrefLang: "en", href: "https://x/en" },
    { hrefLang: "de", href: "https://x/de" },
    { hrefLang: "x-default", href: "https://x/en" },
  ]);
});

test("inserted text is isolated from the direction around it", () => {
  expect(isolate("a@b.de")).toBe("\u2068a@b.de\u2069");
});

/** Runs a script of a page's head against a fake browser. */
function run(
  script: string,
  browser: {
    lang?: string;
    path?: string;
    languages?: string[];
    stored?: string | Error;
    cookie?: string;
  },
) {
  const attributes: Record<string, string> = browser.lang ? { lang: browser.lang } : {};
  const root = {
    lang: browser.lang ?? "",
    dir: "",
    getAttribute: (name: string) => attributes[name] ?? null,
    setAttribute: (name: string, value: string) => {
      attributes[name] = value;
    },
  };
  const replaced: string[] = [];
  const storage = {
    getItem: () => {
      if (browser.stored instanceof Error) throw browser.stored;
      return browser.stored ?? null;
    },
  };
  const location = {
    pathname: browser.path ?? "/",
    search: "?q=1",
    hash: "#top",
    replace: (url: string) => replaced.push(url),
  };
  new Function("localStorage", "document", "navigator", "location", script)(
    storage,
    { cookie: browser.cookie ?? "", documentElement: root },
    { languages: browser.languages ?? [] },
    location,
  );
  return { root: { lang: root.lang, dir: root.dir }, attributes, replaced };
}

describe("the script of a static page", () => {
  const script = languageScript({ en: "ltr", de: "ltr", he: "rtl" }, "en");

  test("sets language and direction from the browser and marks the page", () => {
    const { root, attributes } = run(script, { languages: ["he-IL"] });
    expect(root).toEqual({ lang: "he", dir: "rtl" });
    expect(attributes["data-unlocalized"]).toBe("");
  });

  test("leaves a page alone that was made in a language", () => {
    const { root, attributes } = run(script, { lang: "en", languages: ["he-IL"] });
    expect(root).toEqual({ lang: "en", dir: "" });
    expect(attributes["data-unlocalized"]).toBeUndefined();
  });

  test("keeps a value from ending the script element", () => {
    const odd = "</script>\u2028";
    const scripts = [languageScript({ [odd]: "ltr" }, odd), redirectScript([odd], odd)];
    for (const text of scripts) expect(text).not.toMatch(/<\/script|\u2028/i);
    expect(run(scripts[0] as string, {}).root.lang).toBe(odd);
  });

  test("prefers the choice in storage, then the cookie", () => {
    expect(run(script, { stored: "de", languages: ["he"] }).root.lang).toBe("de");
    expect(run(script, { cookie: "a=1; lang=he" }).root.lang).toBe("he");
    expect(run(script, { stored: new Error("blocked"), cookie: "lang=de" }).root.lang).toBe("de");
  });
});

describe("the redirect of an address without prefix", () => {
  const script = redirectScript(["en", "de"], "en");

  test("takes the home page to the browser's language, keeping query and anchor", () => {
    expect(run(script, { path: "/", languages: ["de-DE"] }).replaced).toEqual(["/de/?q=1#top"]);
  });

  test("takes every address to a chosen language", () => {
    expect(run(script, { path: "/docs/x", stored: "de" }).replaced).toEqual(["/de/docs/x?q=1#top"]);
  });

  test("lets a link keep its language when nothing was chosen", () => {
    expect(run(script, { path: "/docs/x", languages: ["de"] }).replaced).toEqual([]);
    expect(run(script, { path: "/docs/x", languages: ["de"], stored: "fr" }).replaced).toEqual([]);
  });

  test("leaves the base language, a choice of it and prefixed addresses alone", () => {
    expect(run(script, { languages: ["en-US"] }).replaced).toEqual([]);
    expect(run(script, { languages: ["de"], stored: "en" }).replaced).toEqual([]);
    expect(run(script, { path: "/de/docs", languages: ["fr"], stored: "en" }).replaced).toEqual([]);
  });
});
