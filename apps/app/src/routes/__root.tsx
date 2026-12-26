import { themeScript } from "@repo/ui/theme";
import { IconBook, IconNotes, IconSettings } from "@tabler/icons-react";
import {
  ClientOnly,
  createRootRoute,
  HeadContent,
  Link,
  Outlet,
  Scripts,
} from "@tanstack/react-router";
import { type ReactNode, useEffect } from "react";
import { config } from "../lib/config";
import { useBackgroundSync } from "../lib/hooks";
import styles from "../styles.css?url";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "theme-color", content: config.brandColor },
    ],
    links: [
      { rel: "stylesheet", href: styles },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "icon", href: "/icon.svg" },
    ],
  }),
  shellComponent: Document,
  component: Layout,
  notFoundComponent: () => <p>This page does not exist.</p>,
});

function Document({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
        {/* Before the app's modules, which read it. The native app has no server to serve it. */}
        {!import.meta.env.NATIVE && <script src="/app-config.js" />}
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: a constant from our own package. */}
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function Background() {
  useBackgroundSync();
  useEffect(() => {
    // Not in development, where cached files would hide changes. Not in Tauri, which is local.
    if (import.meta.env.PROD && location.protocol.startsWith("http")) {
      void navigator.serviceWorker?.register("/sw.js");
    }
  }, []);
  return null;
}

const link = "flex items-center gap-2 rounded-lg px-3 py-2 text-muted hover:text-text";

function Layout() {
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 p-4">
      <ClientOnly>
        <Background />
      </ClientOnly>
      <nav className="flex gap-1 border-b border-line pb-2 text-sm font-semibold">
        <Link to="/" className={link} activeProps={{ className: "text-text" }}>
          <IconBook size={18} /> Read
        </Link>
        <Link to="/notes" className={link} activeProps={{ className: "text-text" }}>
          <IconNotes size={18} /> Notes
        </Link>
        <Link to="/settings" className={link} activeProps={{ className: "text-text" }}>
          <IconSettings size={18} /> Settings
        </Link>
      </nav>
      <main>
        <Outlet />
      </main>
      <footer className="flex gap-4 border-t border-line pt-3 text-sm text-muted">
        <Link to="/legal/privacy">Privacy</Link>
        <Link to="/legal/imprint">Imprint</Link>
      </footer>
    </div>
  );
}
