import { describe, expect, test } from "bun:test";
import { newLibraries } from "../lib/dependencies.ts";

const manifest = (value: object) => JSON.stringify(value);

describe("new libraries", () => {
  test("are names a package.json did not have, not newer versions", () => {
    const before = manifest({ dependencies: { react: "19.0.0" } });
    const after = manifest({
      dependencies: { react: "19.1.0" },
      devDependencies: { vitest: "4.0.0" },
      peerDependencies: { react: "19" },
      optionalDependencies: { "lib-alias": "npm:@scope/other@1.0.0" },
    });
    expect(newLibraries("apps/app/package.json", before, after)).toEqual([
      "vitest",
      "@scope/other",
    ]);
    expect(newLibraries("package.json", after, before)).toEqual([]);
  });

  test("cannot be ruled out when a manifest does not parse", () => {
    expect(newLibraries("package.json", "{}", "{")).toEqual(["unreadable manifest"]);
    expect(newLibraries("Cargo.toml", "", "[dependencies")).toEqual(["unreadable manifest"]);
  });

  test("are found in every table of a Cargo.toml", () => {
    const before = '[dependencies]\ntokio = "1"\n';
    const after = `[dependencies]
tokio = { version = "2", features = ["rt"] }
json = { package = "serde_json", version = "1" }
[dev-dependencies]
pretty = "1"
[build-dependencies]
cc = "1"
[target.'cfg(windows)'.dependencies]
windows = "1"
[workspace.dependencies]
anyhow = "1"
`;
    expect(newLibraries("functions/api/Cargo.toml", before, after).sort()).toEqual([
      "anyhow",
      "cc",
      "pretty",
      "serde_json",
      "windows",
    ]);
  });
});
