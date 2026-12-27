/**
 * Prepares the translations of an app for its build.
 *
 * `project.inlang/settings.json` names the languages and is what the Fink editor reads, so it
 * loads the message format from a CDN. A build compiles a copy of it that loads the same version
 * from the installed, locked package: no code from the network, and the build works offline.
 * The copy can also carry two test languages, generated from English.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";

/**
 * `en-XA` is much longer than English, `he-XB` is written from right to left in Hebrew letters,
 * `ja-XA` in wide Japanese letters without spaces, so that a line breaks between any two.
 */
export const TEST_LOCALES = { "en-XA": "longer", "he-XB": "rtl", "ja-XA": "unspaced" } as const;
export type TestLanguage = (typeof TEST_LOCALES)[keyof typeof TEST_LOCALES];

/** Test languages are in the development server and in builds for tests, never in a release. */
export const testLanguages = (development: boolean): boolean =>
  development || process.env.I18N_TEST === "1";

const PLUGIN = "@inlang/plugin-message-format";
const PLUGIN_URL = new RegExp(
  `^https://cdn\\.jsdelivr\\.net/npm/${PLUGIN}@([\\d.]+)/dist/index\\.js$`,
);

/** One message: a text, or the variants of a plural or a selection. */
export type Message = string | readonly { readonly match: Record<string, string> }[];
export type Messages = Record<string, Message>;

export interface Settings {
  readonly baseLocale: string;
  readonly locales: readonly string[];
  readonly modules: readonly string[];
  readonly [key: string]: unknown;
}

/** Escaped braces and placeholders stay as they are when a text is changed. */
const PROTECTED = /(\\[\\{}]|\{[^{}]*\})/;
const PLACEHOLDER = /(?<!\\)\{([^{}]*)\}/g;

/**
 * Bidirectional embeddings and overrides. They reorder the text around them, which can disguise
 * what a button or a warning says. Marks and isolates, which right-to-left texts need, are fine.
 */
const REORDERING = /[\u202A-\u202E]/;

const patterns = (message: Message): string[] =>
  typeof message === "string" ? [message] : message.flatMap((part) => Object.values(part.match));

const placeholders = (message: Message) =>
  new Set(patterns(message).flatMap((text) => [...text.matchAll(PLACEHOLDER)].map((m) => m[1])));

/** The markup of a text, such as a link, in the order it stands. */
const markup = (text: string) =>
  [...text.matchAll(PLACEHOLDER)]
    .map((found) => found[1] as string)
    .filter((name) => /^[#/]/.test(name));

/** Which tags a text has and how often, whatever their place in the sentence. */
const shape = (text: string) => markup(text).sort().join(" ");

/** Whether each tag closes the one opened last: a page draws a link only then. */
function wellNested(text: string): boolean {
  const open: string[] = [];
  for (const tag of markup(text)) {
    if (tag.endsWith("/")) continue;
    if (tag.startsWith("#")) open.push(tag.slice(1));
    else if (open.pop() !== tag.slice(1)) return false;
  }
  return open.length === 0;
}

/** Whether a text of the translation has the tags of one of the English texts, in a valid order. */
function tagsFit(message: Message, source: Message): boolean {
  const shapes = new Set(patterns(source).map(shape));
  return patterns(message).every((text) => wellNested(text) && shapes.has(shape(text)));
}

/**
 * What a translation must not do: invent keys, change the placeholders, leave a text empty or
 * reorder what is read. A translator cannot break a page or move a link this way. A missing key is
 * fine, English is shown for it.
 */
export function checkMessages(all: Record<string, Messages>, base: string): string[] {
  const english = all[base] ?? {};
  return Object.entries(all).flatMap(([locale, messages]) =>
    Object.entries(messages).flatMap(([key, message]) => {
      const source = english[key];
      if (source === undefined) return [`${locale}: "${key}" does not exist in ${base}`];
      if (patterns(message).some((text) => !text.trim())) return [`${locale}: "${key}" is empty`];
      if (patterns(message).some((text) => REORDERING.test(text))) {
        return [`${locale}: "${key}" has characters that reorder text`];
      }
      const expected = [...placeholders(source)].sort().join(" ");
      const found = [...placeholders(message)].sort().join(" ");
      if (expected !== found) {
        return [`${locale}: "${key}" needs the placeholders "${expected}", not "${found}"`];
      }
      return tagsFit(message, source)
        ? []
        : [`${locale}: "${key}" needs the tags of the English text, opened and closed in order`];
    }),
  );
}

/** Which letter of another alphabet stands for each Latin one. */
const alphabet = (letters: string): Record<string, string> =>
  Object.fromEntries(
    [..."abcdefghijklmnopqrstuvwxyz"].flatMap((latin, i): [string, string][] => {
      const letter = [...letters][i] ?? latin;
      return [
        [latin, letter],
        [latin.toUpperCase(), letter],
      ];
    }),
  );

const ACCENTED: Record<string, string> = Object.fromEntries(
  [..."abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"].map((letter, i): [string, string] => [
    letter,
    [..."áƀçđéƒğĥíĵķļɱñöƥɋřšţüṽŵẋýžÁƁÇĐÉƑĞĤÍĴĶĻṀÑÖƤɊŘŠŢÜṼŴẊÝŽ"][i] ?? letter,
  ]),
);

const HEBREW = alphabet("אבגדהוזחטיכלמנסעפצקרשתךםןף");

/** Without spaces, and with the punctuation of those languages. */
const JAPANESE: Record<string, string> = {
  ...alphabet("あいうえおかきくけこさしすせそ日本語漢字中文設定表示"),
  " ": "",
  ".": "。",
  ",": "、",
  "!": "！",
  "?": "？",
};

const LETTERS: Record<TestLanguage, Record<string, string>> = {
  longer: ACCENTED,
  rtl: HEBREW,
  unspaced: JAPANESE,
};

/** How much longer than English a translation can get, by the length of the English text. */
const growth = (length: number) =>
  length <= 10 ? 3 : length <= 20 ? 2 : length <= 30 ? 1.8 : length <= 70 ? 1.6 : 1.4;

const FILLER = " ĺöřéɱ ïƥšüɱ đöĺöř šíţ áɱéţ";

/** One text of a test language. Placeholders and escaped braces are left alone. */
export function pseudoText(text: string, language: TestLanguage): string {
  const letters = LETTERS[language];
  const parts = text.split(PROTECTED);
  // Odd parts are the protected ones.
  const changed = parts
    .map((part, i) => (i % 2 ? part : [...part].map((c) => letters[c] ?? c).join("")))
    .join("");
  if (language !== "longer") return changed;
  const length = parts.filter((_, i) => i % 2 === 0).join("").length;
  const extra = Math.ceil(length * (growth(length) - 1));
  return `[${changed}${FILLER.repeat(Math.ceil(extra / FILLER.length)).slice(0, extra)}]`;
}

export function pseudoMessages(english: Messages, language: TestLanguage): Messages {
  const change = (message: Message): Message =>
    typeof message === "string"
      ? pseudoText(message, language)
      : message.map((part) => ({
          ...part,
          match: Object.fromEntries(
            Object.entries(part.match).map(([when, text]) => [when, pseudoText(text, language)]),
          ),
        }));
  return Object.fromEntries(
    Object.entries(english).map(([key, message]) => [key, change(message)]),
  );
}

/** A path as project settings write it, with slashes on every system. */
const settingsPath = (from: string, to: string) => relative(from, to).split(sep).join("/");

/** The settings of the copy that is built, placed in `directory`. */
export function buildSettings(
  settings: Settings,
  where: { root: string; directory: string; pluginVersion: string },
  testLanguages: boolean,
): Settings {
  const modules = settings.modules.map((url) => {
    const version = PLUGIN_URL.exec(url)?.[1];
    if (!version) throw new Error(`project.inlang: only ${PLUGIN} is supported, not ${url}`);
    if (version !== where.pluginVersion) {
      throw new Error(
        `project.inlang names ${PLUGIN}@${version}, installed is ${where.pluginVersion}`,
      );
    }
    const file = join(where.root, "node_modules", PLUGIN, "dist/index.js");
    return settingsPath(where.directory, file);
  });
  const messages = settingsPath(where.directory, join(where.root, "messages"));
  return {
    ...settings,
    modules,
    locales: testLanguages ? [...settings.locales, ...Object.keys(TEST_LOCALES)] : settings.locales,
    // A file that only one of the two places has is read from there.
    "plugin.inlang.messageFormat": {
      pathPattern: [`${messages}/{locale}.json`, "./{locale}.json"],
    },
  };
}

const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8"));

/** A message file without its `$schema` line; a language that has none yet is empty. */
function readMessages(path: string): Messages {
  try {
    const { $schema: _, ...messages } = readJson(path);
    return messages;
  } catch (error) {
    if ((error as { code?: string }).code === "ENOENT") return {};
    throw error;
  }
}

export function loadMessages(root: string, locales: readonly string[]): Record<string, Messages> {
  return Object.fromEntries(
    locales.map((locale) => [locale, readMessages(join(root, "messages", `${locale}.json`))]),
  );
}

export interface Project {
  /** The project the app compiles. */
  readonly path: string;
  readonly baseLocale: string;
  /** The languages of this build, test languages included. */
  readonly locales: readonly string[];
}

/** Checks the translations and writes the project that the app in `app` compiles. */
export function prepareProject(options: {
  root: string;
  app: string;
  testLanguages: boolean;
}): Project {
  const { root, app, testLanguages } = options;
  const settings: Settings = readJson(join(root, "project.inlang/settings.json"));
  const messages = loadMessages(root, settings.locales);
  const problems = checkMessages(messages, settings.baseLocale);
  if (problems.length) throw new Error(`Translations:\n${problems.join("\n")}`);

  // One per app, because both may build at the same time.
  const directory = join(app, ".i18n");
  const project = join(directory, "project.inlang");
  mkdirSync(project, { recursive: true });
  if (testLanguages) {
    const english = messages[settings.baseLocale] ?? {};
    for (const [locale, language] of Object.entries(TEST_LOCALES)) {
      const file = join(directory, `${locale}.json`);
      writeFileSync(file, JSON.stringify(pseudoMessages(english, language)));
    }
  }
  const pluginVersion = readJson(join(root, "node_modules", PLUGIN, "package.json")).version;
  const copy = buildSettings(
    settings,
    { root, directory: dirname(project), pluginVersion },
    testLanguages,
  );
  writeFileSync(join(project, "settings.json"), JSON.stringify(copy, null, 2));
  return { path: project, baseLocale: copy.baseLocale, locales: copy.locales };
}
