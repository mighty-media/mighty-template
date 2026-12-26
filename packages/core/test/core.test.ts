import { describe, expect, test } from "bun:test";
import {
  decodeNote,
  encodeNote,
  heads,
  MAX_NOTE_LENGTH,
  resolveDocument,
  type Version,
} from "../src/index.ts";

const version = (id: string, createdAt: number, extra: Partial<Version> = {}): Version => ({
  id,
  createdAt,
  documentId: "d",
  kind: "note",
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

describe("notes", () => {
  test("round trip", () => {
    const note = { title: "T", body: "B", ref: "genesis/1" };
    expect(decodeNote(encodeNote(note))).toEqual(note);
  });
  test("tolerates broken content", () => {
    expect(decodeNote("nope")).toEqual({ title: "", body: "", ref: null });
    expect(decodeNote("null")).toEqual({ title: "", body: "", ref: null });
  });
  test("rejects oversized notes", () => {
    const body = "x".repeat(MAX_NOTE_LENGTH + 1);
    expect(() => encodeNote({ title: "", body, ref: null })).toThrow(RangeError);
  });
});
