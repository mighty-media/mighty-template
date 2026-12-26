import app from "../../../../app.config.json";

export const config = {
  ...app,
  appwrite:
    import.meta.env.VITE_APPWRITE_ENDPOINT && import.meta.env.VITE_APPWRITE_PROJECT_ID
      ? {
          endpoint: import.meta.env.VITE_APPWRITE_ENDPOINT as string,
          projectId: import.meta.env.VITE_APPWRITE_PROJECT_ID as string,
        }
      : null,
};

export function seo(title: string, description: string, path: string) {
  return {
    meta: [
      { title: `${title} · ${config.name}` },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
    ],
    links: [{ rel: "canonical", href: `${config.appUrl}${path}` }],
  };
}
