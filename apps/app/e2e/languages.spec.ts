/**
 * Every page in every language. Besides English and German there are three test languages,
 * generated from English: `en-XA` is much longer, `he-XB` is written from right to left, `ja-XA`
 * has no spaces. They are only in builds made with `bun run build:test`.
 */
import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import app from "../../../app.config.json" with { type: "json" };
import { misfits, untranslated } from "../../../scripts/lib/layout.ts";

const LANGUAGES = [
  { code: "en", dir: "ltr" },
  { code: "de", dir: "ltr" },
  { code: "en-XA", dir: "ltr" },
  { code: "he-XB", dir: "rtl" },
  { code: "ja-XA", dir: "ltr" },
] as const;
const PAGES = ["/", "/settings", "/legal/privacy", "/legal/imprint", "/nowhere"];
/** A small phone, a tablet and a laptop. */
const WIDTHS = [320, 768, 1280];
/** Text on the screen that is no translation: names and the placeholders of the template. */
const NOT_TRANSLATED = [
  app.name,
  "{{name, address, contact}}",
  "{{name}}",
  "{{address}}",
  "{{email}}",
];

const choose = (context: BrowserContext, baseURL: string | undefined, language: string) =>
  context.addCookies([{ name: "lang", value: language, url: baseURL as string }]);

/** The page and, on the settings, everything that loads after it. */
async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole("combobox")).toBeVisible();
  if (path === "/settings") await expect(page.getByRole("textbox").first()).toBeVisible();
}

test.beforeAll(async ({ playwright }, info) => {
  const request = await playwright.request.newContext({ baseURL: info.project.use.baseURL });
  const html = await (await request.get("/", { headers: { cookie: "lang=en-XA" } })).text();
  expect(html, "build with `bun run build:test` first").toContain('lang="en-XA"');
  await request.dispose();
});

for (const { code, dir } of LANGUAGES) {
  test(`every page fits in ${code}`, async ({ page, context, baseURL }) => {
    await choose(context, baseURL, code);
    for (const path of PAGES) {
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 800 });
        await open(page, path);
        await expect(page.locator("html")).toHaveAttribute("lang", code);
        await expect(page.locator("html")).toHaveAttribute("dir", dir);
        expect(await misfits(page), `${path} at ${width}px`).toEqual([]);
        if (code === "en-XA") {
          expect(await untranslated(page, NOT_TRANSLATED), path).toEqual([]);
        }
      }
      // Text twice as large, as people set it who read with difficulty.
      await page.setViewportSize({ width: 320, height: 800 });
      await page.addStyleTag({ content: "html { font-size: 200% }" });
      expect(await misfits(page), `${path} with large text`).toEqual([]);
    }
  });
}

/** Longer than a phone is wide, without a place to break. */
const EMAIL = "someone.with.a.very.long.name@a-rather-long-company-domain.example";

async function fitsAlsoWithLargeText(page: Page, state: string) {
  expect(await misfits(page), state).toEqual([]);
  const large = await page.addStyleTag({ content: "html { font-size: 200% }" });
  await expect(page.locator("html")).toHaveCSS("font-size", "32px");
  expect(await misfits(page), `${state}, large text`).toEqual([]);
  await large.evaluate((style) => (style as Element).remove());
}

test.describe("the account and its states", () => {
  // A service worker would answer for the deployment's settings instead of the fake ones.
  test.use({ serviceWorkers: "block" });

  for (const { code } of LANGUAGES) {
    test(`fit in ${code}`, async ({ page, context, baseURL }) => {
      await choose(context, baseURL, code);
      // A made-up backend on the app's own address, which its security policy allows.
      await page.route("**/app-config.js", (route) =>
        route.fulfill({
          contentType: "text/javascript",
          body: `window.__APP_CONFIG__={appwriteEndpoint:"${baseURL}/fake/v1",appwriteProjectId:"test"};`,
        }),
      );
      let attempts = 0;
      await page.route("**/fake/v1/**", (route) => {
        const { pathname } = new URL(route.request().url());
        if (pathname.endsWith("/account/sessions/email") && attempts++ === 0) {
          const type = "user_invalid_credentials";
          return route.fulfill({ status: 401, json: { type, message: "No", code: 401 } });
        }
        return route.fulfill({ json: { $id: "made-up", email: EMAIL } });
      });
      await page.addInitScript(() =>
        Object.defineProperty(Notification, "permission", { get: () => "denied" }),
      );
      await page.setViewportSize({ width: 320, height: 800 });
      await open(page, "/settings");
      const signIn = async () => {
        await page.locator("input[type=email]").fill(EMAIL);
        await page.locator("input[type=password]").fill("made-up-password");
        const form = page.locator("form", { has: page.locator("input[type=email]") });
        await form.locator("button[type=submit]").first().click();
      };
      await fitsAlsoWithLargeText(page, "signed out, notifications refused");

      await signIn();
      await expect(page.getByRole("alert")).toBeVisible();
      await fitsAlsoWithLargeText(page, "wrong password");

      await signIn();
      await expect(page.getByText(EMAIL)).toBeVisible();
      await fitsAlsoWithLargeText(page, "signed in");

      await page.getByRole("button").last().click();
      await fitsAlsoWithLargeText(page, "before deleting");
    });
  }
});

// The checks themselves: a page that breaks every rule must not pass.
test("what does not fit and what is not translated is found", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.setContent(`<div style="width:80px;overflow:hidden">Incomprehensibilities</div>
    <div style="width:12px;overflow-wrap:anywhere">Squeezed</div>
    <p style="position:relative;left:300px">Gone</p>
    <input aria-label="Name">`);
  expect(await misfits(page)).toEqual(
    expect.arrayContaining([
      "the page scrolls sideways",
      expect.stringContaining("leaves the screen: P"),
      'cut off or sticking out: "Incomprehensibilities"',
      'squeezed into a column: "Squeezed"',
    ]),
  );
  expect(await untranslated(page, ["Gone", "Squeezed"])).toEqual(["Incomprehensibilities", "Name"]);

  // As between pieces of code in a table: the pieces are short, the lines of the box are not.
  await page.setContent(`<div style="white-space:pre"><b>words before</b> a
b
c <b>words after</b></div>`);
  expect(await misfits(page)).toEqual([]);
});

test("the start and the end of a line swap right to left", async ({ page, context, baseURL }) => {
  for (const { code, dir } of LANGUAGES) {
    await choose(context, baseURL, code);
    await open(page, "/");
    const picker = await page.getByRole("combobox").boundingBox();
    const home = await page.getByRole("navigation").getByRole("link").first().boundingBox();
    expect((picker?.x ?? 0) > (home?.x ?? 0), code).toBe(dir === "ltr");
  }
});

test("the app speaks the browser's language", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, locale: "de-AT" });
  const page = await context.newPage();
  await open(page, "/settings");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Einstellungen");
  await expect(page).toHaveTitle(`Einstellungen · ${app.name}`);
  await context.close();
});

test("a choice wins although its cookie is gone", async ({ page }) => {
  // Safari drops a cookie that a script wrote after a week, and keeps local storage.
  await page.addInitScript(() => localStorage.setItem("lang", "de"));
  await page.goto("/settings");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Einstellungen");
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
});

test("a chosen language stays, also offline", async ({ page, context }) => {
  await open(page, "/settings");
  await page.getByRole("combobox").selectOption("de");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Einstellungen");
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Einstellungen");

  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await context.setOffline(true);
  await page.goto("/");
  await expect(page.getByRole("navigation")).toContainText("Einstellungen");
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
});
