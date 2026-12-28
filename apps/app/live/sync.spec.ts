/**
 * Runs against a real Appwrite: `LIVE_APP_URL` is an app that is connected to it. It creates
 * throwaway accounts, so never point it at production.
 */
import { expect, type Page, test } from "@playwright/test";

const password = "live-test-password-1";
const nameOnProfile = "synced across devices";

async function signIn(page: Page, email: string, button: "Sign in" | "Create account") {
  await page.goto("/settings");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: button }).click();
}

// The address stands between invisible marks that keep its direction, so it is matched on its own.
const signedIn = (page: Page, email: string) =>
  expect(page.getByText("Signed in as")).toContainText(email);

/** The push that carries the profile, so that the other device only looks after it arrived. */
const pushed = (page: Page) =>
  page.waitForResponse(
    (response) =>
      response.url().endsWith("/functions/api/executions") &&
      !!response.request().postData()?.includes(nameOnProfile),
  );

const profileName = (page: Page) => page.getByRole("textbox", { name: "Your name" });

test("data reaches a second device, and deleting the account removes it", async ({ browser }) => {
  const email = `live-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
  const first = await (await browser.newContext()).newPage();
  await signIn(first, email, "Create account");
  await signedIn(first, email);

  const push = pushed(first);
  await profileName(first).fill(nameOnProfile);
  await first.getByRole("button", { name: "Save" }).click();
  expect((await (await push).json()).responseStatusCode).toBe(200);

  const second = await (await browser.newContext()).newPage();
  await signIn(second, email, "Sign in");
  await signedIn(second, email);
  await expect(profileName(second)).toHaveValue(nameOnProfile);

  await second.getByRole("button", { name: "Delete account" }).click();
  await second.getByRole("button", { name: "Really delete everything" }).click();
  await expect(second.getByLabel("Email")).toBeVisible();

  const third = await (await browser.newContext()).newPage();
  await signIn(third, email, "Sign in");
  await expect(third.getByRole("alert")).toBeVisible();
});
