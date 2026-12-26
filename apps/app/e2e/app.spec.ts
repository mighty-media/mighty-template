import { expect, type Page, test } from "@playwright/test";

async function writeNote(page: Page, text: string) {
  const fields = page.getByRole("textbox", { name: "Note" });
  await expect(page.getByRole("button", { name: "New note" })).toBeVisible();
  const before = await fields.count();
  await page.getByRole("button", { name: "New note" }).click();
  // New notes appear at the top.
  await expect(fields).toHaveCount(before + 1);
  const field = fields.first();
  await field.fill(text);
  await field.blur();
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

test("public content is rendered on the server", async ({ request }) => {
  const html = await (await request.get("/read/psalms/23")).text();
  expect(html).toContain("The LORD is my shepherd");
  expect(html).toContain("<title>Psalm 23");
  expect((await request.get("/read/unknown/1")).status()).toBe(404);
});

test("notes survive a reload", async ({ page }) => {
  await page.goto("/read/genesis/1");
  await writeNote(page, "stays here");
  await expect(page.getByRole("textbox", { name: "Note" })).toHaveValue("stays here");
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Note" })).toHaveValue("stays here");
});

test("works offline, including pages never opened before", async ({ page, context }) => {
  await page.goto("/");
  await offlineReady(page);
  await context.setOffline(true);
  await page.goto("/read/psalms/23");
  await expect(page.getByText("The LORD is my shepherd")).toBeVisible();
  await writeNote(page, "written offline");
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Note" })).toHaveValue("written offline");
});

test("several tabs share one database, also after the first tab closes", async ({ context }) => {
  const first = await context.newPage();
  await first.goto("/notes");
  await writeNote(first, "from tab one");
  const second = await context.newPage();
  await second.goto("/notes");
  await expect(second.getByRole("textbox", { name: "Note" })).toHaveValue("from tab one");
  await writeNote(second, "from tab two");
  await expect(first.getByRole("textbox", { name: "Note" })).toHaveCount(2);

  await first.close();
  await writeNote(second, "after takeover");
  // Saving is asynchronous: wait until the history has it before reloading.
  await expect(second.getByRole("textbox", { name: "Note" })).toHaveCount(3);
  await second.getByRole("button", { name: "History" }).first().click();
  await expect(second.getByRole("listitem").filter({ hasText: "after takeover" })).toBeVisible();
  await second.reload();
  const texts = second.getByRole("textbox", { name: "Note" });
  await expect(texts).toHaveCount(3);
  await expect(texts.first()).toHaveValue("after takeover");
});

test("history restores an earlier text", async ({ page }) => {
  await page.goto("/notes");
  await writeNote(page, "first");
  const field = page.getByRole("textbox", { name: "Note" });
  await field.fill("second");
  await field.blur();
  await page.getByRole("button", { name: "History" }).click();
  await page.getByRole("listitem").filter({ hasText: "first" }).getByRole("button").click();
  await expect(field).toHaveValue("first");
});
