/** What makes an app its own, and which files carry it. Used by `new-app.ts`. */
import { accessibleShade } from "./lib/color.ts";

/** The template's own address on GitHub, in the badges of the README. */
const REPOSITORY = /mighty-media\/mighty-template/g;
/** The template's container images; a new app publishes and runs its own. */
const IMAGES = /ghcr\.io\/mighty-media\/mighty-template/g;
/** The compose project name, which also names the database on Appwrite's network. */
const PROJECT = /:-mighty-template\}/g;
/** The placeholder of the support portal; a new app gets `support.<its domain>`. */
const SUPPORT = /https:\/\/support\.example\.com/g;

const DOCS = "apps/website/content/docs";
/** Docs pages that link into the repository, such as to its security policy or project board. */
const LINKING_PAGES = [
  "app-map",
  "automation",
  "code",
  "design",
  "licence",
  "new-app",
  "pull-requests",
  "specs",
];

// The backgrounds of `packages/ui/src/styles.css` and of the docs sidebar (Fumadocs).
const LIGHT = ["#ffffff", "#fafafb", "#f1f1f1"];
const DARK = ["#19191c", "#222226"];
export interface Identity {
  readonly name: string;
  readonly identifier: string;
  readonly domain: string;
  readonly color: string;
  /** `owner/name` on GitHub, where the app's images are published. */
  readonly repository: string;
}

export function validate(input: Partial<Identity>): Identity {
  const { name = "", identifier = "", domain = "", color = "" } = input;
  if (!/^[\p{L}\p{N}][\p{L}\p{N} -]{0,29}$/u.test(name)) {
    throw new Error("--name: up to 30 letters, digits, spaces or hyphens");
  }
  // Valid for both stores: Android forbids hyphens, iOS forbids underscores.
  // Neither pattern can backtrack badly: every repeated group starts with a dot.
  // nosemgrep
  if (!/^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*){2,}$/.test(identifier)) {
    throw new Error("--identifier: like com.company.app, lowercase letters and digits");
  }
  // nosemgrep
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain)) throw new Error("--domain: like example.com");
  if (!/^#[0-9a-f]{6}$/i.test(color)) throw new Error("--color: like #2f6fed");
  // Without a GitHub remote the images keep a placeholder, so that nothing pulls another app's.
  const repository = input.repository?.toLowerCase() || `{{github-owner}}/${slugify(name)}`;
  return { name, identifier, domain, color: color.toLowerCase(), repository };
}

/** `owner/name` of a GitHub remote, or nothing for any other address. */
export function repositoryFromRemote(url: string): string | undefined {
  return /github\.com[/:]([\w.-]+\/[\w.-]+?)(\.git)?\/?$/.exec(url.trim())?.[1];
}

export const slugify = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFKD")
    // Drop the accents that NFKD split off, so that "ü" becomes "u" and not "u-".
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "app";

// The shapes of the few JSON files that are rewritten.
interface JsonFile {
  [key: string]: unknown;
  app: { windows: [{ title: string }] };
}

const json = (text: string, change: (value: JsonFile) => void) => {
  const value = JSON.parse(text);
  change(value);
  return `${JSON.stringify(value, null, 2)}\n`;
};

/** One rewrite per file. `previousColor` is what the template currently uses. */
export function rewrites(
  to: Identity,
  previousColor: string,
): Record<string, (text: string) => string> {
  const recolor = (text: string) => text.replaceAll(previousColor, to.color);
  const resupport = (text: string) => text.replace(SUPPORT, `https://support.${to.domain}`);
  const reimage = (text: string) => text.replace(IMAGES, `ghcr.io/${to.repository}`);
  // A new app must not collect money for the template's author by accident.
  const unfund = (text: string) =>
    text.replace(/## [^\n]*Support the project\n[\s\S]*?\n(?=## )/, "");
  const rehome = (text: string) => text.replace(REPOSITORY, to.repository);
  return {
    "README.md": (text) => unfund(resupport(rehome(text))),
    ".github/FUNDING.yml": () => "# Your donation page, e.g. ko_fi: your-name\n",
    ...Object.fromEntries(LINKING_PAGES.map((page) => [`${DOCS}/${page}.mdx`, rehome])),
    [`${DOCS}/contributing.mdx`]: (text) => resupport(rehome(text)),
    // Two apps on one server must not share a project name or a database address.
    "deploy/compose.yml": (text) => reimage(text).replace(PROJECT, `:-${slugify(to.name)}}`),
    "deploy/.env.example": reimage,
    ".github/ISSUE_TEMPLATE/config.yml": resupport,
    "app.config.json": (text) =>
      json(text, (v) => {
        Object.assign(v, {
          name: to.name,
          slug: slugify(to.name),
          identifier: to.identifier,
          appUrl: `https://app.${to.domain}`,
          websiteUrl: `https://${to.domain}`,
          brandColor: to.color,
        });
      }),
    "package.json": (text) =>
      json(text, (v) => {
        v.name = slugify(to.name);
      }),
    "apps/app/src-tauri/tauri.conf.json": (text) =>
      json(text, (v) => {
        v.productName = to.name;
        v.identifier = to.identifier;
        v.app.windows[0].title = to.name;
      }),
    "apps/app/public/manifest.webmanifest": (text) =>
      json(text, (v) => {
        v.name = to.name;
        v.short_name = to.name.slice(0, 12);
        v.theme_color = to.color;
      }),
    "apps/app/public/icon.svg": recolor,
    "apps/website/public/icon.svg": recolor,
    "packages/ui/src/styles.css": (text) =>
      text
        .replace(/(--brand-on-light: )#[0-9a-f]{6}/, `$1${accessibleShade(to.color, LIGHT)}`)
        .replace(/(--brand-on-dark: )#[0-9a-f]{6}/, `$1${accessibleShade(to.color, DARK)}`),
  };
}
