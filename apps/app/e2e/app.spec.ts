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
