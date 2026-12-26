import { fontPreloads } from "@repo/ui/fonts";
import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { RootProvider } from "fumadocs-ui/provider/tanstack";
import type { ReactNode } from "react";
import SearchDialog from "../components/search";
import styles from "../styles.css?url";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      // Lets the live tests wait for the revision they were started for.
      ...(import.meta.env.COMMIT ? [{ name: "commit", content: import.meta.env.COMMIT }] : []),
    ],
    links: [
      ...fontPreloads,
      { rel: "stylesheet", href: styles },
      { rel: "icon", href: "/icon.svg" },
    ],
  }),
  shellComponent: Document,
  component: () => <Outlet />,
});

function Document({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
        {/* Deployment settings. Containers overwrite the file when they start. */}
        <script src="/app-config.js" />
      </head>
      <body className="flex min-h-screen flex-col">
        {/* The search index is a static file that is searched in the browser. */}
        <RootProvider search={{ SearchDialog }}>{children}</RootProvider>
        <Scripts />
      </body>
    </html>
  );
}
