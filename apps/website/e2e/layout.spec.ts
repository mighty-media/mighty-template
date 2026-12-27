/** The layout check that the language tests of both apps rely on, tried on made-up boxes. */
import { expect, test } from "@playwright/test";
import { misfits } from "../../../scripts/lib/layout.ts";

test("a box that leaves its words a few letters of room is a misfit", async ({ page }) => {
  await page.setContent(`<div style="width: 2em">one two six ten</div>`);
  expect(await misfits(page)).toEqual(['squeezed into a column: "one two six ten"']);
});

// As between pieces of code in a table: the pieces are short, the lines of the box are not.
test("short pieces of long lines are no misfit", async ({ page }) => {
  await page.setContent(
    `<div style="white-space: pre"><b>words before</b> a\nb\nc <b>words after</b></div>`,
  );
  expect(await misfits(page)).toEqual([]);
});
