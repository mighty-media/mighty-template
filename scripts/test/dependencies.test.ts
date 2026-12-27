import { describe, expect, test } from "bun:test";
import { majorUpdates, newLibraries } from "../lib/dependencies.ts";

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

describe("major updates", () => {
  test("are a new first number, or below 1.0 a new second one", () => {
    const before = manifest({
      dependencies: { react: "19.0.0", sql: "0.5.0", tabs: "0.5.1", s3: "npm:s3-client@2.0.0" },
      devDependencies: { typescript: "^5.9.0", core: "workspace:*" },
    });
    const after = manifest({
      dependencies: { react: "19.1.0", sql: "0.6.0", tabs: "0.5.9", s3: "npm:s3-client@3.0.0" },
      devDependencies: { typescript: "7.0.0", core: "workspace:*", vitest: "4.0.0" },
    });
    expect(majorUpdates("package.json", before, after)).toEqual(["sql", "s3-client", "typescript"]);
  });

  test("are found in a Cargo.toml, whatever form a version has", () => {
    const before = `[dependencies]
tokio = "1.40"
axum = { version = "0.7", features = ["json"] }
core = { path = "../core" }
serde = "1"
`;
    const after = `[dependencies]
tokio = "2.0"
axum = { version = "0.8" }
core = { path = "../core" }
serde = "1.0.200"
`;
    expect(majorUpdates("functions/api/Cargo.toml", before, after)).toEqual(["tokio", "axum"]);
  });

  test("cannot be ruled out when a manifest does not parse", () => {
    expect(majorUpdates("package.json", "{}", "{")).toEqual(["unreadable manifest"]);
  });
});
