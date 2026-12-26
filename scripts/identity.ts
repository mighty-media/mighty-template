/** What makes an app its own, and which files carry it. Used by `new-app.ts`. */
import { accessibleShade } from "./lib/color.ts";

/** The template's support portal; a new app gets `support.<its domain>`. */
const SUPPORT = /https:\/\/support\.mighty-media\.org/g;

// The backgrounds of `packages/ui/src/styles.css` and of the docs sidebar (Fumadocs).
const LIGHT = ["#ffffff", "#fafafb", "#f1f1f1"];
const DARK = ["#19191c", "#222226"];
export interface Identity {
  readonly name: string;
  readonly identifier: string;
  readonly domain: string;
  readonly color: string;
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
  return { name, identifier, domain, color: color.toLowerCase() };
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
  // A new app must not collect money for the template's author by accident.
  const unfund = (text: string) => text.replace(/## Support the project\n[\s\S]*?\n(?=## )/, "");
  return {
    "README.md": (text) => unfund(resupport(text)),
    ".github/FUNDING.yml": () => "# Your donation page, e.g. ko_fi: your-name\n",
    "CONTRIBUTING.md": resupport,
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
