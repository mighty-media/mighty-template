import { afterEach, describe, expect, mock, test } from "bun:test";
import { isTauri, notifications } from "../src/index.ts";

const scope = globalThis as Record<string, unknown>;
let granted = false;
let sent = 0;

mock.module("@tauri-apps/plugin-notification", () => ({
  isPermissionGranted: async () => granted,
  requestPermission: async () => "granted",
  sendNotification: () => sent++,
}));

afterEach(() => {
  delete scope.__TAURI_INTERNALS__;
  delete scope.Notification;
});

describe("notifications", () => {
  test("reports unsupported environments", async () => {
    expect(isTauri()).toBe(false);
    expect(await notifications().permission()).toBe("unsupported");
    expect(await notifications().request()).toBe("unsupported");
    expect(await notifications().show("a", "b")).toBe(false);
  });

  test("uses the web API", async () => {
    let shown = 0;
    scope.Notification = class {
      static permission = "granted";
      static requestPermission = async () => "granted";
      constructor() {
        shown++;
      }
    };
    expect(await notifications().request()).toBe("granted");
    expect(await notifications().show("a", "b")).toBe(true);
    expect(shown).toBe(1);
  });

  test("uses the Tauri plugin inside the native shell", async () => {
    scope.__TAURI_INTERNALS__ = {};
    expect(await notifications().permission()).toBe("default");
    expect(await notifications().show("a", "b")).toBe(false);
    expect(await notifications().request()).toBe("granted");
    granted = true;
    expect(await notifications().show("a", "b")).toBe(true);
    expect(sent).toBe(1);
  });
});
