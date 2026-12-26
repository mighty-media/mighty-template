/** Read-only checks of a deployed app: pages render, hydrate without errors and are accessible. */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(colorScheme, () => {
    test.use({ colorScheme });
    for (const path of ["/", "/read/psalms/23", "/notes", "/settings", "/legal/privacy"]) {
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
