/** Device features behind one interface, so that no other package checks which shell it runs in. */
export const isTauri = (): boolean => "__TAURI_INTERNALS__" in globalThis;

export type NotificationPermissionState = "granted" | "denied" | "default" | "unsupported";

export interface Notifications {
  permission(): Promise<NotificationPermissionState>;
  /** Must be called from a user gesture. */
  request(): Promise<NotificationPermissionState>;
  /** Shows a local notification now. Returns `false` without permission. */
  show(title: string, body: string): Promise<boolean>;
}

const webNotifications: Notifications = {
  async permission() {
    return "Notification" in globalThis ? Notification.permission : "unsupported";
  },
  async request() {
    return "Notification" in globalThis ? Notification.requestPermission() : "unsupported";
  },
  async show(title, body) {
    if ((await this.permission()) !== "granted") return false;
    // Android browsers only allow notifications through a service worker.
    const registration = await globalThis.navigator?.serviceWorker?.getRegistration();
    if (registration) await registration.showNotification(title, { body });
    else new Notification(title, { body });
    return true;
  },
};

const tauriNotifications: Notifications = {
  async permission() {
    const plugin = await import("@tauri-apps/plugin-notification");
    return (await plugin.isPermissionGranted()) ? "granted" : "default";
  },
  async request() {
    const plugin = await import("@tauri-apps/plugin-notification");
    return plugin.requestPermission();
  },
  async show(title, body) {
    const plugin = await import("@tauri-apps/plugin-notification");
    if (!(await plugin.isPermissionGranted())) return false;
    plugin.sendNotification({ title, body });
    return true;
  },
};

export function notifications(): Notifications {
  return isTauri() ? tauriNotifications : webNotifications;
}
