import { expect, test } from "bun:test";
import { configScript, runtimeConfig } from "../src/config.ts";

test("runtime names win over build time names, and empty values are left out", () => {
  const config = runtimeConfig({
    APPWRITE_ENDPOINT: "https://backend.example.com/v1",
    VITE_APPWRITE_ENDPOINT: "https://build.example.com/v1",
    VITE_APPWRITE_PROJECT_ID: "from-build",
    ANALYTICS_URL: "  ",
    APPWRITE_VCS_COMMIT_HASH: "abc123",
  });
  expect(config).toEqual({
    appwriteEndpoint: "https://backend.example.com/v1",
    appwriteProjectId: "from-build",
    commit: "abc123",
  });
});

test("the script hands the values to the browser unchanged", () => {
  const config = { feedbackUrl: 'https://example.com/"quoted"' };
  const window: { __APP_CONFIG__?: unknown } = {};
  new Function("window", configScript(config))(window);
  expect(window.__APP_CONFIG__).toEqual(config);
});
