import { describe, expect, test } from "bun:test";
import {
  decodeProfile,
  encodeProfile,
  heads,
  MAX_NAME_LENGTH,
  resolveDocument,
  type Version,
} from "../src/index.ts";

const version = (id: string, createdAt: number, extra: Partial<Version> = {}): Version => ({
  id,
  createdAt,
  documentId: "d",
  kind: "profile",
  parentId: null,
  mergeParentId: null,
  ownerId: "",
  content: "{}",
  deleted: false,
  deviceId: "x",
  ...extra,
});

describe("history", () => {
  test("concurrent edits keep both versions and pick the newer one", () => {
    const state = resolveDocument([
      version("a", 1),
      version("b", 2, { parentId: "a" }),
      version("c", 3, { parentId: "a" }),
    ]);
    expect(state?.current.id).toBe("c");
    expect(state?.conflicts.map((v) => v.id)).toEqual(["b"]);
  });

  test("a merge version settles the conflict", () => {
    const list = [
      version("a", 1),
      version("b", 2, { parentId: "a" }),
      version("c", 3, { parentId: "a" }),
      version("d", 4, { parentId: "c", mergeParentId: "b" }),
    ];
    expect(heads(list).map((v) => v.id)).toEqual(["d"]);
  });

  test("equal timestamps resolve the same way in any order", () => {
    const [a, b] = [version("a", 1), version("b", 1)];
    expect(resolveDocument([a, b])?.current.id).toBe("b");
    expect(resolveDocument([b, a])?.current.id).toBe("b");
  });

  test("no versions, no document", () => expect(resolveDocument([])).toBeNull());
});

describe("profile", () => {
  test("round trip", () => {
    expect(decodeProfile(encodeProfile({ name: "Ada" }))).toEqual({ name: "Ada" });
  });
  test("tolerates broken content", () => {
    expect(decodeProfile("nope")).toEqual({ name: "" });
    expect(decodeProfile("null")).toEqual({ name: "" });
    expect(decodeProfile('{"name":1}')).toEqual({ name: "" });
  });
  test("rejects a name that is too long", () => {
    const name = "x".repeat(MAX_NAME_LENGTH + 1);
    expect(() => encodeProfile({ name })).toThrow(RangeError);
  });
});
