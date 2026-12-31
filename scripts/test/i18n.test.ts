import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  buildSettings,
  checkMessages,
  loadMessages,
  prepareProject,
  pseudoMessages,
  pseudoText,
  type Settings,
  TEST_LOCALES,
  testLanguages,
} from "../lib/i18n.ts";

const root = join(import.meta.dir, "../..");
const settings: Settings = JSON.parse(
  readFileSync(join(root, "project.inlang/settings.json"), "utf8"),
);

describe("the template's languages", () => {
  const all = loadMessages(root, settings.locales);

  test("follow the rules and are complete", () => {
    expect(checkMessages(all, settings.baseLocale)).toEqual([]);
    const english = Object.keys(all[settings.baseLocale] ?? {}).sort();
    for (const locale of settings.locales) {
      expect(Object.keys(all[locale] ?? {}).sort(), locale).toEqual(english);
    }
  });

  test("include no test language", () => {
    expect(settings.locales.filter((locale) => locale in TEST_LOCALES)).toEqual([]);
  });
});

describe("what a translation must not do", () => {
  const english = { greeting: "Hello {name}", link: "See {#link}here{/link}", title: "Title" };

  test("is found", () => {
    const problems = checkMessages(
      {
        en: english,
        de: { greeting: "Hallo {nme}", link: "Siehe hier", title: " ", more: "Mehr" },
      },
      "en",
    );
    expect(problems).toEqual([
      'de: "greeting" needs the placeholders "name", not "nme"',
      'de: "link" needs the placeholders "#link /link", not ""',
      'de: "title" is empty',
      'de: "more" does not exist in en',
    ]);
  });

  test("includes tags that are doubled or closed before they open", () => {
    const de = { link: "Siehe {/link}hier{#link}" };
    const he = { link: "{#link}a{/link} {#link}b{/link}" };
    const order = "needs the tags of the English text, opened and closed in order";
    expect(checkMessages({ en: english, de, he }, "en")).toEqual([
      `de: "link" ${order}`,
      `he: "link" ${order}`,
    ]);
  });

  test("includes reordering what is read, but not the marks of right-to-left texts", () => {
    const de = { greeting: "\u202E{name} ollaH", title: "\u200F\u2067Titel\u2069" };
    expect(checkMessages({ en: english, de }, "en")).toEqual([
      'de: "greeting" has characters that reorder text',
    ]);
  });

  test("but a missing text is fine: English is shown", () => {
    expect(checkMessages({ en: english, de: {} }, "en")).toEqual([]);
  });

  test("plural variants keep their placeholders, escaped braces count as text", () => {
    const plural = [{ match: { "count=one": "{count} file", "count=other": "{count} files" } }];
    const translated = [{ match: { "count=one": "eine Datei", "count=other": "{count} Dateien" } }];
    expect(checkMessages({ en: { files: plural }, de: { files: translated } }, "en")).toEqual([]);
    expect(checkMessages({ en: { a: "\\{x\\}" }, de: { a: "\\{y\\}" } }, "en")).toEqual([]);
  });
});

test("a message file that cannot be read stops the build", () => {
  const broken = mkdtempSync(join(tmpdir(), "i18n-"));
  mkdirSync(join(broken, "messages"));
  writeFileSync(join(broken, "messages/en.json"), "{");
  expect(() => loadMessages(broken, ["en"])).toThrow(SyntaxError);
  rmSync(broken, { recursive: true });
});

describe("test languages", () => {
  test("make text longer, the short ones most, and leave placeholders alone", () => {
    const short = pseudoText("Save", "longer");
    expect(short).toBe("[Šáṽé ĺöřéɱ ï]");
    expect([...short].length - 2).toBe("Save".length * 3);
    const long = pseudoText(
      "{name}, this sentence is long enough to be running text now.",
      "longer",
    );
    expect(long).toStartWith("[{name}, ţĥíš");
    expect([...long].length).toBeGreaterThan(75);
  });

  test("write right to left in Hebrew letters, as long as English", () => {
    const text = pseudoText("Open {name}", "rtl");
    expect(text).toMatch(/^[֐-׿]{4} \{name\}$/);
  });

  test("write like Japanese, without spaces and with its punctuation", () => {
    const text = pseudoText("Open {name}, then save.", "unspaced");
    expect(text).toMatch(
      /^[\u3040-\u30ff\u4e00-\u9fff]{4}\{name\}、[\u3040-\u30ff\u4e00-\u9fff]{8}。$/,
    );
  });

  test("change every variant of a plural", () => {
    const files = [{ match: { "count=one": "file", "count=other": "files" } }];
    const [part] = pseudoMessages({ files }, "rtl").files as typeof files;
    expect(Object.values(part?.match ?? {}).join(" ")).not.toMatch(/[a-z]/);
  });

  test("are only in development and test builds", () => {
    const before = process.env.I18N_TEST;
    delete process.env.I18N_TEST;
    expect(testLanguages(true)).toBe(true);
    expect(testLanguages(false)).toBe(false);
    process.env.I18N_TEST = "1";
    expect(testLanguages(false)).toBe(true);
    if (before === undefined) delete process.env.I18N_TEST;
    else process.env.I18N_TEST = before;
  });
});

const plugin = "@inlang/plugin-message-format";
const installed = `./node_modules/${plugin}/dist/index.js`;

describe("the settings a build compiles", () => {
  const given: Settings = { baseLocale: "en", locales: ["en", "de"], modules: [installed] };
  const where = { root: "/repo", directory: "/repo/apps/app/.i18n" };

  test("load the message format from the installed package", () => {
    const copy = buildSettings(given, where, false);
    expect(copy.modules).toEqual([`../../../node_modules/${plugin}/dist/index.js`]);
    expect(copy.locales).toEqual(["en", "de"]);
    expect(buildSettings(given, where, true).locales).toEqual([
      "en",
      "de",
      "en-XA",
      "he-XB",
      "ja-XA",
    ]);
  });

  test.each([
    `https://cdn.jsdelivr.net/npm/${plugin}@4.6.4/dist/index.js`,
    "./node_modules/another-plugin/dist/index.js",
  ])("refuse code from the network and other plugins: %s", (module) => {
    expect(() => buildSettings({ ...given, modules: [module] }, where, false)).toThrow("only");
  });

  test("are what the repository's own project names", () => {
    const own = JSON.parse(
      readFileSync(join(import.meta.dir, "../../project.inlang/settings.json"), "utf8"),
    );
    expect(own.modules).toEqual([installed]);
  });
});

describe("preparing a build", () => {
  let folder = "";
  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  const write = (path: string, content: unknown) => {
    mkdirSync(join(folder, path, ".."), { recursive: true });
    writeFileSync(join(folder, path), JSON.stringify(content));
  };

  const repository = (german: Record<string, string>) => {
    folder = mkdtempSync(join(tmpdir(), "i18n-"));
    write("project.inlang/settings.json", {
      baseLocale: "en",
      locales: ["en", "de", "he"],
      modules: [installed],
    });
    write("messages/en.json", { $schema: "x", title: "Title" });
    write("messages/de.json", german);
    return { root: folder, app: join(folder, "apps/app") };
  };

  test("writes the project and the test languages into the app", () => {
    const project = prepareProject({ ...repository({ title: "Titel" }), testLanguages: true });
    expect(project.locales).toEqual(["en", "de", "he", "en-XA", "he-XB", "ja-XA"]);
    expect(project.baseLocale).toBe("en");
    const copy = JSON.parse(readFileSync(join(project.path, "settings.json"), "utf8"));
    expect(copy["plugin.inlang.messageFormat"].pathPattern).toEqual([
      "../../../messages/{locale}.json",
      "./{locale}.json",
    ]);
    const pseudo = JSON.parse(readFileSync(join(project.path, "../he-XB.json"), "utf8"));
    expect(Object.keys(pseudo)).toEqual(["title"]);
  });

  test("stops on a broken translation", () => {
    const options = repository({ titel: "Titel" });
    expect(() => prepareProject({ ...options, testLanguages: false })).toThrow(
      'de: "titel" does not exist in en',
    );
  });
});
