import { DirectionProvider, LanguagePicker } from "@repo/ui";
import { fontPreloadsFor } from "@repo/ui/fonts";
import { readLanguage, saveLanguage } from "@repo/ui/language";
import { themeScript } from "@repo/ui/theme";
import { IconHome, IconSettings } from "@tabler/icons-react";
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
import { changeLanguage, LANGUAGE_SCRIPT, useTextReady, useUnlocalizedPage } from "../lib/language";
import { m } from "../paraglide/messages";
import { getLocale, getTextDirection, locales } from "../paraglide/runtime";
import styles from "../styles.css?url";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "theme-color", content: config.brandColor },
    ],
    links: [
      ...fontPreloadsFor(getLocale()),
      { rel: "stylesheet", href: styles },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "icon", href: "/icon.svg" },
    ],
  }),
  shellComponent: Document,
  component: Layout,
  notFoundComponent: () => <p>{m.not_found()}</p>,
});

function Document({ children }: { children: ReactNode }) {
  // The shell is built once for every language; `LANGUAGE_SCRIPT` completes it.
  const unlocalized = useUnlocalizedPage();
  return (
    <html
      lang={unlocalized ? undefined : getLocale()}
      dir={unlocalized ? undefined : getTextDirection()}
      suppressHydrationWarning
    >
      <head>
        <HeadContent />
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: a constant from our own package. */}
        <script dangerouslySetInnerHTML={{ __html: LANGUAGE_SCRIPT }} />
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
    // Safari keeps a cookie that a script wrote for a week only, so it is written again.
    const chosen = readLanguage();
    if (chosen) saveLanguage(chosen);
    // Not in development, where cached files would hide changes. Not in Tauri, which is local.
    if (import.meta.env.PROD && location.protocol.startsWith("http")) {
      void navigator.serviceWorker?.register("/sw.js");
    }
  }, []);
  return null;
}

const link = "flex items-center gap-2 rounded-lg px-3 py-2 text-muted-foreground hover:text-text";

function Layout() {
  const ready = useTextReady();
  return (
    <DirectionProvider direction={getTextDirection()}>
      <div className="mx-auto flex max-w-3xl flex-col gap-6 p-4">
        <ClientOnly>
          <Background />
        </ClientOnly>
        <header className="flex flex-wrap items-center gap-2 border-b border-line pb-2">
          <nav className="flex flex-wrap gap-1 text-sm font-semibold">
            <Link to="/" className={link} activeProps={{ className: "text-text" }}>
              <IconHome size={18} className="shrink-0" /> {ready && m.nav_home()}
            </Link>
            <Link to="/settings" className={link} activeProps={{ className: "text-text" }}>
              <IconSettings size={18} className="shrink-0" /> {ready && m.nav_settings()}
            </Link>
          </nav>
          {/* At the far end of the line, also when long words push it onto its own line. */}
          <ClientOnly>
            <LanguagePicker
              className="ms-auto"
              languages={locales}
              value={getLocale()}
              label={m.language_label()}
              onChange={changeLanguage}
            />
          </ClientOnly>
        </header>
        <main>
          <Outlet />
        </main>
        <footer className="flex flex-wrap gap-4 border-t border-line pt-3 text-sm text-muted-foreground">
          <Link to="/legal/privacy">{ready && m.footer_privacy()}</Link>
          <Link to="/legal/imprint">{ready && m.footer_imprint()}</Link>
        </footer>
      </div>
    </DirectionProvider>
  );
}
