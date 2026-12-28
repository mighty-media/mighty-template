import { expect, test } from "bun:test";
import { isAllowed, licenseOf } from "../lib/license.ts";

test("understands SPDX expressions", () => {
  expect(isAllowed("MIT")).toBe(true);
  expect(isAllowed("apache-2.0")).toBe(true);
  expect(isAllowed("(MIT OR GPL-3.0)")).toBe(true);
  // Apache 2.0 with more permissions, as `deny.toml` allows it for Rust.
  expect(isAllowed("(Apache-2.0 WITH LLVM-exception)")).toBe(true);
  expect(isAllowed("MIT AND GPL-3.0")).toBe(false);
  expect(isAllowed("GPL-3.0-only")).toBe(false);
  expect(isAllowed("none")).toBe(false);
});

test("reads every way package.json states a licence", () => {
  expect(licenseOf({ license: "ISC" })).toBe("ISC");
  expect(licenseOf({ license: { type: "MIT" } })).toBe("MIT");
  expect(licenseOf({ licenses: [{ type: "MIT" }, "Apache-2.0"] })).toBe("MIT OR Apache-2.0");
  expect(licenseOf({})).toBe("none");
});
