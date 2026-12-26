/**
 * Settings that differ between deployments of the same build. All of them are public: they end up
 * in the browser, so nothing secret may ever be added here.
 */
export interface RuntimeConfig {
  readonly appwriteEndpoint?: string;
  readonly appwriteProjectId?: string;
  readonly analyticsUrl?: string;
  readonly analyticsSiteId?: string;
  readonly feedbackUrl?: string;
  /** The deployed revision, so that the live tests can wait for the right one. */
  readonly commit?: string;
}

const VARIABLES: Record<keyof RuntimeConfig, readonly string[]> = {
  appwriteEndpoint: ["APPWRITE_ENDPOINT", "VITE_APPWRITE_ENDPOINT"],
  appwriteProjectId: ["APPWRITE_PROJECT_ID", "VITE_APPWRITE_PROJECT_ID"],
  analyticsUrl: ["ANALYTICS_URL", "VITE_ANALYTICS_URL"],
  analyticsSiteId: ["ANALYTICS_SITE_ID", "VITE_ANALYTICS_SITE_ID"],
  feedbackUrl: ["FEEDBACK_URL", "VITE_FEEDBACK_URL"],
  commit: ["COMMIT_SHA", "APPWRITE_VCS_COMMIT_HASH"],
};

/** Reads the settings from environment variables. The first name that has a value wins. */
export function runtimeConfig(env: Record<string, string | undefined>): RuntimeConfig {
  const entries = Object.entries(VARIABLES).flatMap(([key, names]) => {
    const value = names.map((name) => env[name]?.trim()).find(Boolean);
    return value ? [[key, value]] : [];
  });
  return Object.fromEntries(entries);
}

/** The script that hands the settings to the browser. */
export const configScript = (config: RuntimeConfig): string =>
  `window.__APP_CONFIG__=${JSON.stringify(config)};`;
