/**
 * CI entry of `apps.yml` and `stores.yml` (specs/0012).
 *
 *   bun scripts/package-app.ts collect <platform> <arch> <bundle folder> <out folder>
 *     copies the downloads of one build under their final names.
 *   bun scripts/package-app.ts linux <folder>
 *     writes the Flatpak and Snap descriptions for the Debian package unpacked in <folder>/root.
 *   bun scripts/package-app.ts stores <version> <SHA256SUMS> <out folder>
 *     writes the winget package of a release and, when PAGES_URL is set, the settings of the
 *     F-Droid repository. Reads REPO, SUMMARY, LICENSE_ID and PAGES_URL from the environment.
 */
import { copyFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { Glob } from "bun";
import {
  type App,
  assetNames,
  checksums,
  EXTENSIONS,
  fdroid,
  flatpak,
  isFinished,
  snap,
  winget,
} from "./lib/packaging.ts";

const root = new URL("..", import.meta.url);
const tauri = await Bun.file(new URL("apps/app/src-tauri/tauri.conf.json", root)).json();
const config = await Bun.file(new URL("app.config.json", root)).json();
const app: App = {
  id: String(tauri.identifier),
  name: String(tauri.productName),
  slug: String(config.slug),
  version: String(tauri.version),
};

const [command, ...args] = process.argv.slice(2);
if (command === "collect" && args.length === 4) {
  const [platform, arch, from, to] = args as [string, string, string, string];
  const found = new Glob(`**/*.{${EXTENSIONS.join(",")}}`).scanSync(from);
  const files = [...found].filter(isFinished);
  await mkdir(to, { recursive: true });
  for (const [file, name] of assetNames(app, platform, arch, files)) {
    await copyFile(join(from, file), join(to, name));
    console.log(name);
  }
} else if (command === "linux" && args.length === 1) {
  const folder = args[0] as string;
  const { manifest, desktop } = flatpak(app);
  await Bun.write(join(folder, "manifest.json"), JSON.stringify(manifest, null, 2));
  await Bun.write(join(folder, "app.desktop"), desktop);
  const store = snap(app);
  await Bun.write(join(folder, "snap/snapcraft.yaml"), JSON.stringify(store.snapcraft, null, 2));
  await Bun.write(join(folder, `root/usr/share/applications/${app.slug}.desktop`), store.desktop);
} else if (command === "stores" && args.length === 3) {
  const [version, sums, out] = args as [string, string, string];
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`Not a version: ${version}`);
  const { REPO, SUMMARY, LICENSE_ID, PAGES_URL } = process.env;
  if (!REPO) throw new Error("REPO is required");
  const released = { ...app, version };
  const listing = {
    publisher: String(tauri.bundle.publisher ?? REPO.split("/")[0]),
    summary: SUMMARY || app.name,
    // GitHub answers NOASSERTION for a licence it cannot name.
    license: LICENSE_ID && LICENSE_ID !== "NOASSERTION" ? LICENSE_ID : "Proprietary",
    website: String(config.websiteUrl),
    source: `https://github.com/${REPO}`,
  };
  // Text is written as it is, everything else as JSON.
  const write = async (folder: string, files: Record<string, string | object>) => {
    for (const [name, content] of Object.entries(files)) {
      const text = typeof content === "string" ? content : JSON.stringify(content, null, 2);
      await Bun.write(join(out, folder, name), text);
    }
  };
  const published = checksums(await Bun.file(sums).text());
  await write("winget", winget(released, listing, published).files);
  if (PAGES_URL) {
    await write("fdroid", fdroid(released, listing, PAGES_URL).files);
    const icon = Bun.file(new URL("apps/app/src-tauri/icons/icon.png", root));
    await Bun.write(join(out, "fdroid/icon.png"), icon);
  }
} else {
  throw new Error("Use: collect <platform> <arch> <from> <to>, linux <folder>, or stores …");
}
