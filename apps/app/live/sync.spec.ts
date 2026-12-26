/**
 * Runs against a real Appwrite: `LIVE_APP_URL` is an app that is connected to it. It creates
 * throwaway accounts, so never point it at production.
 */
import { expect, type Page, test } from "@playwright/test";

const password = "live-test-password-1";
const note = "synced across devices";

async function signIn(page: Page, email: string, button: "Sign in" | "Create account") {
  await page.goto("/settings");
  await page.getByPlaceholder("Email").fill(email);
  await page.getByPlaceholder("Password").fill(password);
  await page.getByRole("button", { name: button }).click();
}

const signedIn = (page: Page, email: string) =>
  expect(page.getByText(`Signed in as ${email}`)).toBeVisible();

/** The push that carries the note, so that the other device only looks after it arrived. */
const pushed = (page: Page) =>
  page.waitForResponse(
    (response) =>
      response.url().endsWith("/functions/api/executions") &&
      !!response.request().postData()?.includes(note),
  );

test("a note reaches a second device, and deleting the account removes it", async ({ browser }) => {
  const email = `live-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
  const first = await (await browser.newContext()).newPage();
  await signIn(first, email, "Create account");
  await signedIn(first, email);

  await first.goto("/notes");
  await first.getByRole("button", { name: "New note" }).click();
  const push = pushed(first);
  const field = first.getByRole("textbox", { name: "Note" }).first();
  await field.fill(note);
  await field.blur();
  expect((await (await push).json()).responseStatusCode).toBe(200);

  const second = await (await browser.newContext()).newPage();
  await signIn(second, email, "Sign in");
  await signedIn(second, email);
  await second.goto("/notes");
  await expect(second.getByRole("textbox", { name: "Note" }).first()).toHaveValue(note);

  await second.goto("/settings");
  await second.getByRole("button", { name: "Delete account" }).click();
  await second.getByRole("button", { name: "Really delete everything" }).click();
  await expect(second.getByPlaceholder("Email")).toBeVisible();

  const third = await (await browser.newContext()).newPage();
  await signIn(third, email, "Sign in");
  await expect(third.getByRole("alert")).toBeVisible();
});
