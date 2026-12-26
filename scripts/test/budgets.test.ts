import { expect, test } from "bun:test";
import { failures, median, summary } from "../lib/budgets.ts";

test("median ignores one bad run", () => {
  expect(median([0.4, 0.95, 0.93])).toBe(0.93);
  expect(median([1, 0])).toBe(0.5);
  expect(median([])).toBe(0);
});

test("reports every category under its budget, missing scores included", () => {
  const good = { performance: 0.95, accessibility: 1, "best-practices": 1, seo: 1 };
  expect(failures([good, good, good])).toEqual([]);
  expect(summary([good])).toBe("performance 95, accessibility 100, best-practices 100, seo 100");
  expect(failures([{ ...good, seo: 0.9 }])).toEqual(["seo: 90 is below 100"]);
  expect(failures([{}])).toHaveLength(4);
});
