import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  use: {
    baseURL: "http://localhost:3101",
    // For machines that bring their own Chromium, for example some sandboxes and runners.
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
  },
  webServer: {
    command: "bun run preview --port 3101 --strictPort",
    url: "http://localhost:3101",
    reuseExistingServer: !process.env.CI,
  },
});
