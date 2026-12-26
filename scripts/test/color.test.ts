import { expect, test } from "bun:test";
import { accessibleShade, blend, contrast } from "../lib/color.ts";

test("contrast follows WCAG", () => {
  expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
  expect(contrast("#ffffff", "#ffffff")).toBe(1);
});

test("shades stay as close to the brand as readability allows", () => {
  const light = ["#ffffff", "#fafafb"];
  const dark = ["#19191c", "#222226"];
  for (const color of ["#e4386b", "#2f6fed", "#ffe600", "#111111", "#ffffff"]) {
    for (const backgrounds of [light, dark]) {
      const shade = accessibleShade(color, backgrounds);
      for (const background of backgrounds) {
        expect(contrast(shade, background)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(shade, blend(shade, background, 0.1))).toBeGreaterThanOrEqual(4.5);
      }
    }
  }
  expect(blend("#ff0000", "#ffffff", 0.5)).toBe("#ff8080");
  // Already readable colors stay unchanged.
  expect(accessibleShade("#1d4ed8", light)).toBe("#1d4ed8");
});
