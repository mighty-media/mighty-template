import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const name = (page: Page) => page.getByRole("textbox", { name: "Your name" });

async function saveName(page: Page, value: string) {
  await name(page).fill(value);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status")).toHaveText("Saved");
}

/** Resolves once the service worker controls the page and has cached the app. */
const offlineReady = (page: Page) =>
  page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((r) =>
        navigator.serviceWorker.addEventListener("controllerchange", r, { once: true }),
      );
    }
  });

test("the start page is rendered on the server", async ({ request }) => {
  const html = await (await request.get("/")).text();
  expect(html).toContain("Your app starts here");
  expect(html).toContain('rel="canonical"');
  expect((await request.get("/unknown")).status()).toBe(404);
});

test("saved data survives a reload", async ({ page }) => {
  await page.goto("/settings");
  await saveName(page, "Ada");
  await page.reload();
  await expect(name(page)).toHaveValue("Ada");
});

test("works offline, including pages never opened before", async ({ page, context }) => {
  await page.goto("/");
  await offlineReady(page);
  await context.setOffline(true);
  await page.goto("/settings");
  await saveName(page, "written offline");
  await page.reload();
  await expect(name(page)).toHaveValue("written offline");
});

test("several tabs share one database, also after the first tab closes", async ({ context }) => {
  const first = await context.newPage();
  await first.goto("/settings");
  await saveName(first, "from tab one");
  const second = await context.newPage();
  await second.goto("/settings");
  await expect(name(second)).toHaveValue("from tab one");
  await saveName(second, "from tab two");
  await expect(name(first)).toHaveValue("from tab two");

  await first.close();
  await saveName(second, "after takeover");
  await second.reload();
  await expect(name(second)).toHaveValue("after takeover");
});

test("recovers from a first start that was interrupted", async ({ page }) => {
  // A plain file of the same origin, so that no app code holds the storage yet.
  await page.goto("/robots.txt");
  // What is left when the tab closes while the database prepares its storage: one of its slots.
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const pool = await root.getDirectoryHandle(".app", { create: true });
    const slots = await pool.getDirectoryHandle(".opaque", { create: true });
    await slots.getFileHandle("interrupted", { create: true });
  });

  await page.goto("/settings");
  await saveName(page, "Ada");
  await page.reload();
  await expect(name(page)).toHaveValue("Ada");
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`the shared components are accessible in ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto("/settings");
    await expect(name(page)).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(violations).toEqual([]);
  });
}

test("the shared components follow the theme and work with the keyboard", async ({ page }) => {
  await page.goto("/settings");
  const save = page.getByRole("button", { name: "Save" });
  await page.addStyleTag({ content: ":root { --brand: rgb(1, 2, 3); --radius: 2px; }" });
  await expect(save).toHaveCSS("background-color", "rgb(1, 2, 3)");
  await expect(save).toHaveCSS("border-radius", "2px");

  await name(page).fill("Keyboard");
  await name(page).press("Tab");
  await expect(save).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toHaveText("Saved");
});

/** Stands in for translations until they exist: right to left, three times as long, on a small phone. */
test("nothing overflows right to left with much longer text", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of ["/", "/settings"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    if (path === "/settings") await expect(name(page)).toBeVisible();
    const overflow = await page.evaluate(() => {
      document.documentElement.dir = "rtl";
      for (const element of document.querySelectorAll("button, a, h1, h2, p")) {
        for (const text of element.childNodes) {
          if (text.nodeType !== Node.TEXT_NODE || !text.textContent?.trim()) continue;
          text.textContent = `${text.textContent} ${text.textContent}${text.textContent}`;
        }
      }
      return document.documentElement.scrollWidth - document.documentElement.clientWidth;
    });
    expect(overflow, path).toBe(0);
  }
});
