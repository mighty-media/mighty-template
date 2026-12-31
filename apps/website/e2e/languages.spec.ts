/**
 * The website in every language. Besides English and German there are two test languages,
 * generated from English: `en-XA` is much longer, `he-XB` is written from right to left, `ja-XA`
 * has no spaces. They
 * are only in builds made with `bun run build:test`.
 */
import { expect, type Page, test } from "@playwright/test";
import app from "../../../app.config.json" with { type: "json" };
import { languageName } from "../../../packages/core/src/language.ts";
import { misfits, untranslated } from "../../../scripts/lib/layout.ts";

const LANGUAGES = [
  { code: "en", prefix: "", dir: "ltr" },
  { code: "de", prefix: "/de", dir: "ltr" },
  { code: "en-XA", prefix: "/en-XA", dir: "ltr" },
  { code: "he-XB", prefix: "/he-XB", dir: "rtl" },
  { code: "ja-XA", prefix: "/ja-XA", dir: "ltr" },
] as const;
const PAGES = ["/", "/docs", "/docs/data-and-sync", "/docs/languages"];
/** A small phone, a tablet and a laptop. */
const WIDTHS = [320, 768, 1280];
/** Text on the screen that is no translation: names and the placeholders of the template. */
const NOT_TRANSLATED = [app.name, ...LANGUAGES.map(({ code }) => languageName(code)), "Ctrl", "K"];

/** A visitor without a choice of their own who prefers this language. */
const visitor = (browser: import("@playwright/test").Browser, baseURL: string, locale: string) =>
  browser.newContext({ baseURL, locale });

const head = (html: string, rel: string) =>
  [...html.matchAll(/<link [^>]*>/g)]
    .map(([tag]) => tag)
    .filter((tag) => tag.includes(`rel="${rel}"`))
    .map((tag) => ({
      hrefLang: /hreflang="([^"]*)"/i.exec(tag)?.[1],
      href: /href="([^"]*)"/.exec(tag)?.[1],
    }));

test.beforeAll(async ({ playwright }, info) => {
  const request = await playwright.request.newContext({ baseURL: info.project.use.baseURL });
  const response = await request.get("/en-XA/");
  expect(response.status(), "build with `bun run build:test` first").toBe(200);
  await request.dispose();
});

/** The docs answer clicks and keys only when their scripts have run. */
const alive = (page: Page) => page.waitForLoadState("networkidle");

/** Waits for the layout to settle: the docs measure themselves after a change of size. */
const fits = (page: Page, where: string) => expect.poll(() => misfits(page), where).toEqual([]);

/** The pages of the sitemap, by their address without language. */
const everyPage = async (request: import("@playwright/test").APIRequestContext) => {
  const sitemap = await (await request.get("/sitemap.xml")).text();
  const addresses = [...sitemap.matchAll(/hreflang="x-default" href="([^"]*)"/g)];
  return [...new Set(addresses.map(([, url]) => new URL(url as string).pathname))];
};

// The longest texts on the smallest screen: the layouts that break are found here.
test("every page of the website has room for the longest texts", async ({ page, request }) => {
  test.slow();
  await page.setViewportSize({ width: 320, height: 800 });
  const paths = await everyPage(request);
  expect(paths.length).toBeGreaterThan(PAGES.length);
  for (const path of paths) {
    for (const prefix of ["/en-XA", "/he-XB"]) {
      await page.goto(`${prefix}${path}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.addStyleTag({ content: "html { font-size: 200% }" });
      await fits(page, `${prefix}${path} with large text`);
    }
  }
});

for (const { code, prefix, dir } of LANGUAGES) {
  test(`every page fits in ${code}`, async ({ page }) => {
    for (const path of PAGES) {
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(`${prefix}${path}`);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(page.locator("html")).toHaveAttribute("lang", code);
        await expect(page.locator("html")).toHaveAttribute("dir", dir);
        await fits(page, `${path} at ${width}px`);
        // The documentation itself is English until somebody translates it.
        if (code === "en-XA" && path === "/") {
          expect(await untranslated(page, NOT_TRANSLATED), path).toEqual([]);
        }
      }
      // Text twice as large, as people set it who read with difficulty.
      await page.setViewportSize({ width: 320, height: 800 });
      await page.addStyleTag({ content: "html { font-size: 200% }" });
      await fits(page, `${path} with large text`);
    }
  });

  test(`the menus and the search fit in ${code}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    for (const large of [false, true]) {
      await page.goto(`${prefix}/docs`);
      await alive(page);
      if (large) await page.addStyleTag({ content: "html { font-size: 200% }" });
      await page.locator('[aria-controls="nd-sidebar-mobile"]').first().click();
      await expect(page.locator("#nd-sidebar-mobile")).toBeVisible();
      await fits(page, `the sidebar, large text: ${large}`);
      await page.keyboard.press("Escape");
      await page.keyboard.press("Control+k");
      await page.getByRole("dialog").getByRole("combobox").fill("sqlite");
      await fits(page, `the search, large text: ${large}`);
    }
  });
}

test("only the home page follows the browser, a link keeps its language", async ({
  browser,
  baseURL,
}) => {
  const german = await visitor(browser, baseURL as string, "de-CH");
  const page = await german.newPage();
  await page.goto("/?from=test#top");
  await expect(page).toHaveURL(/\/de\/\?from=test#top$/);
  await page.goto("/docs/backend");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page).toHaveURL(/\/docs\/backend$/);
  // An address with a language is never changed.
  await page.goto("/he-XB/docs");
  await expect(page.locator("html")).toHaveAttribute("lang", "he-XB");
  await german.close();

  const english = await visitor(browser, baseURL as string, "en-GB");
  const other = await english.newPage();
  await other.goto("/docs");
  await expect(other.locator("html")).toHaveAttribute("lang", "en");
  await expect(other).toHaveURL(/\/docs$/);
  await english.close();
});

/** The language list of the header. */
const choose = async (page: Page, language: string) => {
  await page.getByRole("button", { name: /Choose a language|Sprache wählen/ }).click();
  await page.getByRole("button", { name: languageName(language), exact: true }).click();
};

// Nothing redirects a link without a choice, so the links themselves carry the language.
test("links on a page in another language stay in that language", async ({ page }) => {
  for (const path of PAGES) {
    await page.goto(`/de${path}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const links = await page
      .locator("a[href^='/']")
      .evaluateAll((all) => all.map((link) => link.getAttribute("href") as string));
    expect(links.length, path).toBeGreaterThan(0);
    expect(
      links.filter((href) => !/^\/de($|[/?#])/.test(href)),
      path,
    ).toEqual([]);
  }
});

test("a chosen language wins over the browser's from then on", async ({ page }) => {
  await page.goto("/");
  await choose(page, "de");
  await expect(page).toHaveURL(/\/de\/$/);
  await expect(page.getByRole("link", { name: "Doku lesen" })).toBeVisible();
  await page.goto("/docs/backend");
  await expect(page).toHaveURL(/\/de\/docs\/backend$/);
});

test("search engines find every language at its own address", async ({ request }) => {
  const german = await (await request.get("/de/")).text();
  expect(head(german, "canonical")).toEqual([{ href: `${app.websiteUrl}/de/` }]);
  expect(head(german, "alternate")).toContainEqual({
    hrefLang: "de",
    href: `${app.websiteUrl}/de/`,
  });
  expect(head(german, "alternate")).toContainEqual({
    hrefLang: "x-default",
    href: `${app.websiteUrl}/`,
  });

  // Not translated yet: the German address shows English and points to the English one.
  const docs = await (await request.get("/de/docs/backend")).text();
  expect(head(docs, "canonical")).toEqual([{ href: `${app.websiteUrl}/docs/backend` }]);
  expect(head(docs, "alternate")).toEqual([]);

  const sitemap = await (await request.get("/sitemap.xml")).text();
  const listed = [...sitemap.matchAll(/<loc>([^<]*)<\/loc>/g)].map(([, url]) => url);
  expect(listed).toContain(`${app.websiteUrl}/de/`);
  expect(listed).not.toContain(`${app.websiteUrl}/de/docs/backend`);
});

test("search works in every language", async ({ page }) => {
  // The German index, not the English one: untranslated pages read the same in both.
  const index = page.waitForRequest((request) => request.url().endsWith("/api/search/de"));
  await page.goto("/de/docs");
  await alive(page);
  await page.keyboard.press("Control+k");
  await page.getByRole("combobox", { name: "Suchen" }).fill("sqlite");
  await expect(page.getByRole("dialog").getByText("per platform")).toBeVisible();
  await index;
});
