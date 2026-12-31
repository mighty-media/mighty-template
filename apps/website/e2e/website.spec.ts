import { expect, test } from "@playwright/test";

test("docs are prerendered, hydrate and can be searched", async ({ page, request }) => {
  expect(await (await request.get("/docs/architecture")).text()).toContain("Architecture");

  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/docs/architecture");
  await page.getByRole("link", { name: "Data and sync" }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Data and sync");
  await page.keyboard.press("Control+k");
  await page.getByRole("combobox", { name: "Search" }).fill("sqlite");
  await expect(page.getByRole("dialog").getByText("per platform")).toBeVisible();
  expect(errors).toEqual([]);
});

test("the 3D scene on the home page is live on phones", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const scene = page.locator('[data-scene="running"] canvas');
  await expect(scene).toBeVisible();
  const first = await scene.screenshot();
  await expect.poll(async () => first.equals(await scene.screenshot())).toBe(false);
});

test("the docs have a tab for builders, in groups, and one for users", async ({ page }) => {
  await page.goto("/docs");
  const sidebar = page.locator("#nd-sidebar");
  await expect(sidebar.getByText("Contribute", { exact: true })).toBeVisible();
  await sidebar.getByRole("button", { name: /Build/ }).click();
  await page.getByRole("link", { name: /Use/ }).filter({ hasText: "For users of the app" }).click();
  await expect(page).toHaveURL(/\/docs\/use$/);
  await expect(sidebar.getByRole("link", { name: "Guides" })).toBeVisible();
  await expect(sidebar.getByRole("link", { name: "Architecture" })).toHaveCount(0);
});
