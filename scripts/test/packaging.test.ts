import { describe, expect, test } from "bun:test";
import { assetName, assetNames, flatpak, isFinished, snap } from "../lib/packaging.ts";

const app = { id: "com.example.notes", name: "My Notes", slug: "my-notes", version: "1.2.0" };

describe("names of the downloads", () => {
  test("carry app, version, system and processor", () => {
    expect(assetName(app, "linux", "arm64", "deb/My Notes_1.2.0_arm64.deb")).toBe(
      "my-notes-1.2.0-linux-arm64.deb",
    );
    expect(assetName(app, "windows", "x86", "nsis/My Notes_1.2.0_x86-setup.exe")).toBe(
      "my-notes-1.2.0-windows-x86-setup.exe",
    );
  });

  test("Tauri's own tools and the unpacked AppImage are not downloads", () => {
    const files = [
      "appimage/tools/linuxdeploy-07333c6-x86_64.AppImage",
      "appimage\\tools\\linuxdeploy-plugin-appimage.AppImage",
      "appimage/My Notes.AppDir/usr/lib/tool.AppImage",
      "appimage/My Notes_1.2.0_amd64.AppImage",
    ];
    expect(files.filter(isFinished)).toEqual(["appimage/My Notes_1.2.0_amd64.AppImage"]);
  });

  test("every file of a build gets its own", () => {
    expect(assetNames(app, "linux", "x64", ["deb/a.deb", "rpm/a.rpm"])).toEqual([
      ["deb/a.deb", "my-notes-1.2.0-linux-x64.deb"],
      ["rpm/a.rpm", "my-notes-1.2.0-linux-x64.rpm"],
    ]);
  });

  test("a build without a download, two with one name or a stray file fail", () => {
    expect(() => assetNames(app, "macos", "universal", [])).toThrow("made no download");
    expect(() => assetNames(app, "linux", "x64", ["a.deb", "b.deb"])).toThrow("same name");
    expect(() => assetName(app, "linux", "x64", "notes.txt")).toThrow("Not a download");
  });
});

describe("Linux packages made from the Debian package", () => {
  test("the Flatpak installs program, menu entry and icons under its identifier", () => {
    const { manifest, desktop } = flatpak(app);
    const commands = manifest.modules[0]?.["build-commands"].join("\n");
    expect(manifest.command).toBe("my-notes");
    expect(commands).toContain("/app/share/applications/com.example.notes.desktop");
    for (const size of ["32x32", "128x128", "256x256@2"]) {
      const icon = `usr/share/icons/hicolor/${size}/apps`;
      expect(commands).toContain(
        `${icon}/my-notes.png /app/share/icons/hicolor/${size}/apps/com.example.notes.png`,
      );
    }
    expect(desktop).toContain("Exec=my-notes\nIcon=com.example.notes\n");
    // Sandboxed: no access to the files of the user.
    expect(manifest["finish-args"].some((arg) => arg.startsWith("--filesystem"))).toBe(false);
  });

  test("the Snap is strictly confined and starts the program", () => {
    const { snapcraft, desktop } = snap(app);
    expect(snapcraft.confinement).toBe("strict");
    expect(snapcraft.apps["my-notes"]?.command).toBe("usr/bin/my-notes");
    expect(desktop).toContain("Icon=${SNAP}/usr/share/icons/hicolor/128x128/apps/my-notes.png");
    expect(() => snap({ ...app, slug: "a".repeat(41) })).toThrow("40 characters");
  });
});
