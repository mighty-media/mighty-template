/**
 * What the release build needs beyond Tauri: one naming scheme for the downloads, and the
 * descriptions of the Flatpak and the Snap, which are made from the Debian package (specs/0012).
 */

export interface App {
  /** The identifier of `tauri.conf.json`, also the name of the Flatpak. */
  readonly id: string;
  /** The name people read. */
  readonly name: string;
  /** Lowercase with hyphens: the program, the files and the Snap. */
  readonly slug: string;
  readonly version: string;
}

/** What people can download. */
export const EXTENSIONS = ["deb", "rpm", "AppImage", "exe", "msi", "dmg", "apk", "aab"] as const;

/** Tauri leaves its own tools and the unpacked AppImage next to the finished files. */
export const isFinished = (file: string) =>
  !file.split(/[\\/]/).some((part) => part === "tools" || part.endsWith(".AppDir"));

/** `notes-1.2.0-windows-arm64-setup.exe`: readable, and no spaces that GitHub would rewrite. */
export function assetName(app: App, platform: string, arch: string, file: string): string {
  const extension = EXTENSIONS.find((candidate) => file.endsWith(`.${candidate}`));
  if (!extension) throw new Error(`Not a download: ${file}`);
  const setup = extension === "exe" ? "-setup" : "";
  return `${app.slug}-${app.version}-${platform}-${arch}${setup}.${extension}`;
}

/** The downloads under their new names. Two files with one name would overwrite each other. */
export function assetNames(
  app: App,
  platform: string,
  arch: string,
  files: readonly string[],
): [from: string, to: string][] {
  if (files.length === 0) throw new Error(`The build of ${platform} ${arch} made no download`);
  const names = files.map((file): [string, string] => [file, assetName(app, platform, arch, file)]);
  if (new Set(names.map(([, to]) => to)).size !== names.length) {
    throw new Error(`Two downloads of ${platform} ${arch} got the same name: ${files.join(", ")}`);
  }
  return names;
}

const desktopEntry = (app: App, icon: string) =>
  [
    "[Desktop Entry]",
    "Type=Application",
    `Name=${app.name}`,
    `Exec=${app.slug}`,
    `Icon=${icon}`,
    "Categories=Utility;",
    "Terminal=false",
    "",
  ].join("\n");

/** The sizes Tauri puts into the Debian package, from the icons in `tauri.conf.json`. */
const ICON_SIZES = ["32x32", "128x128", "256x256@2"];

const GNOME_RUNTIME = "51";

/** Built next to a folder `root` with the unpacked Debian package and the desktop file. */
export function flatpak(app: App) {
  const icons = ICON_SIZES.map(
    (size) =>
      `install -Dm644 usr/share/icons/hicolor/${size}/apps/${app.slug}.png /app/share/icons/hicolor/${size}/apps/${app.id}.png`,
  );
  const manifest = {
    id: app.id,
    runtime: "org.gnome.Platform",
    "runtime-version": GNOME_RUNTIME,
    sdk: "org.gnome.Sdk",
    command: app.slug,
    // Only what the app does: show a window, sync over the network and notify.
    "finish-args": [
      "--socket=wayland",
      "--socket=fallback-x11",
      "--share=ipc",
      "--share=network",
      "--device=dri",
      "--talk-name=org.freedesktop.Notifications",
    ],
    modules: [
      {
        name: app.slug,
        buildsystem: "simple",
        sources: [
          { type: "dir", path: "root" },
          { type: "file", path: "app.desktop" },
        ],
        "build-commands": [
          `install -Dm755 usr/bin/${app.slug} /app/bin/${app.slug}`,
          `install -Dm644 app.desktop /app/share/applications/${app.id}.desktop`,
          ...icons,
        ],
      },
    ],
  };
  return { manifest, desktop: desktopEntry(app, app.id) };
}

/** JSON is valid YAML, so this is written as `snap/snapcraft.yaml`. */
export function snap(app: App) {
  if (app.slug.length > 40) throw new Error("A Snap name has at most 40 characters");
  const webkit = "lib/$CRAFT_ARCH_TRIPLET_BUILD_FOR/webkit2gtk-4.1";
  const snapcraft = {
    name: app.slug,
    base: "core24",
    version: app.version,
    summary: app.name.slice(0, 78),
    description: app.name,
    grade: "stable",
    confinement: "strict",
    // WebKit looks for its helper programs at a fixed path.
    layout: { [`/usr/${webkit}`]: { bind: `$SNAP/usr/${webkit}` } },
    apps: {
      [app.slug]: {
        command: `usr/bin/${app.slug}`,
        desktop: `usr/share/applications/${app.slug}.desktop`,
        extensions: ["gnome"],
        plugs: ["network"],
      },
    },
    parts: {
      app: {
        plugin: "dump",
        source: "root",
        "stage-packages": ["libwebkit2gtk-4.1-0", "libayatana-appindicator3-1"],
      },
    },
  };
  const icon = `\${SNAP}/usr/share/icons/hicolor/128x128/apps/${app.slug}.png`;
  return { snapcraft, desktop: desktopEntry(app, icon) };
}
