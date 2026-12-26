/**
 * What the release build needs beyond Tauri: one naming scheme for the downloads, and the
 * descriptions of the Flatpak and the Snap, which are made from the Debian package, and of the
 * store listings (specs/0012).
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

/** What a store says about the app, taken from the repository and `app.config.json`. */
export interface Listing {
  /** Who publishes: `bundle.publisher` of Tauri, or the owner of the repository. */
  readonly publisher: string;
  /** One line about the app. */
  readonly summary: string;
  /** SPDX name. */
  readonly license: string;
  readonly website: string;
  /** Address of the repository. */
  readonly source: string;
}

/** `<hash>  <name>` per line, as `sha256sum` writes it. */
export const checksums = (text: string): Map<string, string> =>
  new Map(
    [...text.matchAll(/^([0-9a-f]{64}) [ *](.+)$/gm)].map(([, hash, name]) => [
      name as string,
      hash as string,
    ]),
  );

/** The Windows processors that have an installer, as `specs/0012` lists them. */
const WINDOWS_ARCHES = ["x64", "x86", "arm64"] as const;
const WINGET_SCHEMA = "1.10.0";

/** A part of a winget identifier: no spaces, dots or path characters, at most 32 of them. */
const idPart = (text: string) => text.replace(/[\s.\\/:*?"<>|]/g, "").slice(0, 32);

/**
 * The text of the three files of a winget package, for the released installers. JSON is valid YAML.
 * Each file starts with the address of its schema: `winget validate` fails on a warning without it.
 */
export function winget(app: App, listing: Listing, sums: ReadonlyMap<string, string>) {
  const id = `${idPart(listing.publisher)}.${idPart(app.slug)}`;
  const installers = WINDOWS_ARCHES.map((arch) => {
    const file = assetName(app, "windows", arch, "setup.exe");
    const sha = sums.get(file);
    if (!sha) throw new Error(`The release has no checksum for ${file}`);
    return {
      Architecture: arch,
      InstallerUrl: `${listing.source}/releases/download/v${app.version}/${file}`,
      InstallerSha256: sha.toUpperCase(),
    };
  });
  const manifest = (type: "version" | "installer" | "defaultLocale", fields: object) => {
    const content = {
      PackageIdentifier: id,
      PackageVersion: app.version,
      ...fields,
      ManifestType: type,
      ManifestVersion: WINGET_SCHEMA,
    };
    const schema = `https://aka.ms/winget-manifest.${type}.${WINGET_SCHEMA}.schema.json`;
    return `# yaml-language-server: $schema=${schema}\n${JSON.stringify(content, null, 2)}\n`;
  };
  return {
    id,
    files: {
      [`${id}.yaml`]: manifest("version", { DefaultLocale: "en-US" }),
      // Tauri's installer is per user and registers itself under the product name.
      [`${id}.installer.yaml`]: manifest("installer", {
        InstallerType: "nullsoft",
        Scope: "user",
        ProductCode: app.name,
        Installers: installers,
      }),
      [`${id}.locale.en-US.yaml`]: manifest("defaultLocale", {
        PackageLocale: "en-US",
        Publisher: listing.publisher,
        PackageName: app.name,
        License: listing.license,
        ShortDescription: listing.summary.slice(0, 256),
        PackageUrl: listing.website,
      }),
    },
  };
}

/** F-Droid shows at most this many characters of a summary. */
const SUMMARY_LENGTH = 80;

/**
 * The settings of `fdroidserver` and the text of the listing. The index is signed with the Android
 * key; its password comes from the environment, never from a file.
 */
export function fdroid(app: App, listing: Listing, pages: string) {
  const url = `${pages.replace(/\/+$/, "")}/fdroid/repo`;
  const password = { env: "KEYSTORE_PASSWORD" };
  return {
    url,
    files: {
      "config.yml": {
        repo_url: url,
        repo_name: app.name,
        repo_description: listing.summary,
        repo_icon: "icon.png",
        // Only the newest version: the release it comes from has one.
        archive_older: 0,
        repo_keyalias: "upload",
        keystore: "upload.jks",
        keystorepass: password,
        keypass: password,
      },
      [`metadata/${app.id}.yml`]: {
        Name: app.name,
        Summary: listing.summary.slice(0, SUMMARY_LENGTH),
        Description: listing.summary,
        License: listing.license,
        WebSite: listing.website,
        SourceCode: listing.source,
      },
    },
  };
}
