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
