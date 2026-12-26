import { defineConfig } from "@playwright/test";

/** Tests against a running deployment. Nothing is started here. */
export default defineConfig({
  testDir: "live",
  // A first request may wake up a sleeping server or function.
  expect: { timeout: 30_000 },
  timeout: 120_000,
  use: {
    baseURL: process.env.LIVE_APP_URL ?? "http://localhost:3000",
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
  },
});
