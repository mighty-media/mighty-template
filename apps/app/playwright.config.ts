import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  use: {
    baseURL: "http://localhost:3100",
    // For machines that bring their own Chromium, for example some sandboxes and runners.
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
  },
  // Tests run against the production build, because offline support only exists there.
  webServer: {
    command: "node .output/server/index.mjs",
    url: "http://localhost:3100",
    env: { PORT: "3100" },
    reuseExistingServer: !process.env.CI,
  },
});
