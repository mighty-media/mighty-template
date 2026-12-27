import { languageName } from "@repo/core";
import { fontPreloadsFor } from "@repo/ui/fonts";
import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { RootProvider } from "fumadocs-ui/provider/tanstack";
import type { ReactNode } from "react";
import SearchDialog from "../components/search";
import { fumadocsTexts } from "../lib/fumadocs-texts";
import { changeLanguage, REDIRECT_SCRIPT } from "../lib/language";
import { baseLocale, getLocale, getTextDirection, locales } from "../paraglide/runtime";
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
      ...fontPreloadsFor(getLocale()),
      { rel: "stylesheet", href: styles },
      { rel: "icon", href: "/icon.svg" },
    ],
  }),
  shellComponent: Document,
  component: () => <Outlet />,
});

function Document({ children }: { children: ReactNode }) {
  const locale = getLocale();
  const direction = getTextDirection(locale);
  return (
    <html lang={locale} dir={direction} suppressHydrationWarning>
      <head>
        <HeadContent />
        {locale === baseLocale && (
          // biome-ignore lint/security/noDangerouslySetInnerHtml: a constant from our own package.
          <script dangerouslySetInnerHTML={{ __html: REDIRECT_SCRIPT }} />
        )}
        {/* Deployment settings. Containers overwrite the file when they start. */}
        <script src="/app-config.js" />
      </head>
      <body className="flex min-h-screen flex-col">
        <RootProvider
          dir={direction}
          // The search index is a static file that is searched in the browser.
          search={{ SearchDialog }}
          i18n={{
            locale,
            locales: locales.map((code) => ({ locale: code, name: languageName(code) })),
            onLocaleChange: changeLanguage,
            translations: fumadocsTexts(),
          }}
        >
          {children}
        </RootProvider>
        <Scripts />
      </body>
    </html>
  );
}
