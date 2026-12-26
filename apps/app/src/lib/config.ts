import type { RuntimeConfig } from "@repo/core";
import app from "../../../../app.config.json";

/** Set by `/app-config.js`. Without a server, for example in the native app, build values count. */
const runtime = (globalThis as { __APP_CONFIG__?: RuntimeConfig }).__APP_CONFIG__ ?? {};

const endpoint = runtime.appwriteEndpoint ?? import.meta.env.VITE_APPWRITE_ENDPOINT;
const projectId = runtime.appwriteProjectId ?? import.meta.env.VITE_APPWRITE_PROJECT_ID;
const analyticsUrl = runtime.analyticsUrl ?? import.meta.env.VITE_ANALYTICS_URL;
const analyticsSiteId = runtime.analyticsSiteId ?? import.meta.env.VITE_ANALYTICS_SITE_ID;

export const config = {
  ...app,
  appwrite:
    endpoint && projectId ? { endpoint: endpoint as string, projectId: projectId as string } : null,
  analytics:
    analyticsUrl && analyticsSiteId
      ? { url: analyticsUrl as string, siteId: analyticsSiteId as string }
      : null,
  feedbackUrl: (runtime.feedbackUrl ?? import.meta.env.VITE_FEEDBACK_URL ?? "") as string,
};

export function seo(title: string, description: string, path: string) {
  return {
    meta: [
      { title: title === config.name ? title : `${title} · ${config.name}` },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
    ],
    links: [{ rel: "canonical", href: `${config.appUrl}${path}` }],
  };
}
