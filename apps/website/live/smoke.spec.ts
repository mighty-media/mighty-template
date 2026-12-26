/** Read-only checks of a deployed website: pages render, work without errors and are accessible. */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(colorScheme, () => {
    test.use({ colorScheme });
    for (const path of ["/", "/docs", "/docs/architecture"]) {
      test(`${path} works and is accessible`, async ({ page }) => {
        const errors: string[] = [];
        page.on("pageerror", (error) => errors.push(error.message));
        page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
        const response = await page.goto(path);
        expect(response?.status()).toBe(200);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await page.waitForLoadState("networkidle");
        const axe = await new AxeBuilder({ page }).analyze();
        expect(axe.violations).toEqual([]);
        expect(errors).toEqual([]);
      });
    }
  });
}

test("the docs can be searched", async ({ page }) => {
  await page.goto("/docs");
  const input = page.getByRole("combobox", { name: "Search" });
  // The shortcut only works once the page has hydrated, so it is pressed until the dialog opens.
  await expect(async () => {
    if (!(await input.isVisible())) await page.keyboard.press("Control+k");
    await expect(input).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await input.fill("sync");
  await expect(page.getByRole("dialog").getByText("Data and sync").first()).toBeVisible();
});
