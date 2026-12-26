/**
 * Renames the template into a new app:
 *   bun run new-app --name "My App" --identifier com.company.myapp --domain myapp.com --color "#2f6fed"
 */
import { parseArgs } from "node:util";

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
  if (!/^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*){2,}$/.test(identifier)) {
    throw new Error("--identifier: like com.company.app, lowercase letters and digits");
  }
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain)) throw new Error("--domain: like example.com");
  if (!/^#[0-9a-f]{6}$/i.test(color)) throw new Error("--color: like #2f6fed");
  return { name, identifier, domain, color: color.toLowerCase() };
}

export const slugify = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFKD")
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
  return {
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
    "packages/ui/src/styles.css": recolor,
  };
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      name: { type: "string" },
      identifier: { type: "string" },
      domain: { type: "string" },
      color: { type: "string" },
    },
  });
  const identity = validate(values);
  const root = new URL("..", import.meta.url).pathname;
  const current = await Bun.file(`${root}app.config.json`).json();
  for (const [path, rewrite] of Object.entries(rewrites(identity, current.brandColor))) {
    const file = Bun.file(`${root}${path}`);
    await Bun.write(file, rewrite(await file.text()));
    console.log(`updated ${path}`);
  }
  console.log('Now fill the placeholders: git grep "{{"');
}
