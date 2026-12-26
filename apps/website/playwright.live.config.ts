import { defineConfig } from "@playwright/test";

/** Tests against a running deployment. Nothing is started here. */
export default defineConfig({
  testDir: "live",
  expect: { timeout: 30_000 },
  use: {
    baseURL: process.env.LIVE_WEBSITE_URL ?? "http://localhost:3001",
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
  },
});
