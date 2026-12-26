/**
 * CI entry of `apps.yml` (specs/0012).
 *
 *   bun scripts/package-app.ts collect <platform> <arch> <bundle folder> <out folder>
 *     copies the downloads of one build under their final names.
 *   bun scripts/package-app.ts linux <folder>
 *     writes the Flatpak and Snap descriptions for the Debian package unpacked in <folder>/root.
 */
import { copyFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { Glob } from "bun";
import { type App, assetNames, EXTENSIONS, flatpak, snap } from "./lib/packaging.ts";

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
  // The unpacked AppImage lies next to the finished one and holds files of its own.
  const files = [...found].filter((file) => !file.includes(".AppDir"));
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
} else {
  throw new Error("Use: collect <platform> <arch> <from> <to>, or linux <folder>");
}
