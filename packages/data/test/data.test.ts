import { describe, expect, test } from "bun:test";
import type { Version } from "@repo/core";
import {
  DocumentStore,
  LocalContent,
  migrate,
  type RemoteStore,
  Settings,
  SyncEngine,
  toRequests,
} from "../src/index.ts";
import { callApi, createFunctionRemote } from "../src/remote.ts";
import { createBunDriver } from "./bun-driver.ts";

/** In-memory server with a page size of two, to exercise paging. */
function fakeServer() {
  const rows: Version[] = [];
  const remote: RemoteStore = {
    async push(versions) {
      for (const version of versions) {
        if (!rows.some((r) => r.id === version.id)) rows.push(version);
      }
    },
    async pull(cursor) {
      const page = rows.slice(cursor, cursor + 2);
      return {
        versions: page,
        cursor: cursor + page.length,
        more: cursor + page.length < rows.length,
      };
    },
  };
  return { remote, rows };
}

async function device(remote: RemoteStore, user = { id: "u1" }) {
  const db = createBunDriver();
  await migrate(db);
  const settings = new Settings(db);
  let time = 0;
  let changes = 0;
  const documents = new DocumentStore(db, {
    deviceId: await settings.deviceId(),
    ownerId: () => user.id,
    now: () => ++time,
    onChange: () => changes++,
  });
  const engine = new SyncEngine(documents, settings, remote, () => user.id);
  return { db, settings, documents, engine, user, changes: () => changes };
}

describe("documents", () => {
  test("save, list, remove and restore keep the full history", async () => {
    const { documents } = await device(fakeServer().remote);
    const first = await documents.save("d1", "note", "one");
    await documents.save("d1", "note", "two");
    expect((await documents.list("note"))[0]?.current.content).toBe("two");
    await documents.remove("d1");
    expect(await documents.list("note")).toHaveLength(0);
    await documents.restore(first.id);
    expect((await documents.get("d1"))?.current.content).toBe("one");
    expect(await documents.history("d1")).toHaveLength(4);
    expect(await documents.restore("missing")).toBeNull();
    await documents.remove("missing");
  });

  test("lists by creation, newest first, with conflicts and without deleted documents", async () => {
    const { documents } = await device(fakeServer().remote);
    await documents.save("old", "note", "1");
    await documents.save("new", "note", "2");
    await documents.save("gone", "note", "3");
    await documents.remove("gone");
    await documents.save("other", "bookmark", "4");
    // Editing the older document must not move it up.
    const base = await documents.save("old", "note", "edited");
    // A second device built on the same version: both are heads, one of them is a conflict.
    await documents.receive([
      { ...base, id: "elsewhere", content: "concurrent", createdAt: base.createdAt + 1 },
    ]);
    const list = await documents.list("note");
    expect(list.map((state) => state.current.documentId)).toEqual(["new", "old"]);
    expect(list[1]?.current.content).toBe("concurrent");
    expect(list[1]?.conflicts.map((v) => v.content)).toEqual(["edited"]);
  });

  test("migrating twice is harmless", async () => {
    const { db } = await device(fakeServer().remote);
    await migrate(db);
  });

  test("users on one device never see each other's notes", async () => {
    const user = { id: "" };
    const { documents } = await device(fakeServer().remote, user);
    await documents.save("d1", "note", "written signed out");
    await documents.adoptAnonymous();
    expect(await documents.pending()).toEqual([]);
    user.id = "a";
    await documents.adoptAnonymous();
    expect(await documents.list("note")).toHaveLength(1);
    user.id = "b";
    expect(await documents.list("note")).toHaveLength(0);
    await documents.forget("a");
    user.id = "a";
    expect(await documents.list("note")).toHaveLength(0);
  });
});

describe("sync", () => {
  test("two devices edit offline and converge without loss or duplicates", async () => {
    const server = fakeServer();
    const phone = await device(server.remote);
    const laptop = await device(server.remote);

    await phone.documents.save("d1", "note", "start");
    await phone.engine.sync();
    await laptop.engine.sync();

    await phone.documents.save("d1", "note", "from phone");
    await laptop.documents.save("d1", "note", "from laptop");
    await laptop.documents.save("d2", "note", "second");
    await laptop.documents.save("d3", "note", "third");

    await phone.engine.sync();
    await laptop.engine.sync();
    await phone.engine.sync();

    const [a, b] = [await phone.documents.get("d1"), await laptop.documents.get("d1")];
    expect(a).toEqual(b);
    expect(a?.conflicts).toHaveLength(1);
    expect(await phone.documents.list("note")).toHaveLength(3);
    expect(server.rows).toHaveLength(5);
    expect(await phone.engine.sync()).toEqual({ pushed: 0, pulled: 0 });
    // Receiving what is already there changes nothing.
    const changes = phone.changes();
    expect(await phone.documents.receive(server.rows)).toBe(0);
    expect(phone.changes()).toBe(changes);
    expect(phone.changes()).toBeGreaterThan(0);

    // Saving on top settles the conflict on every device.
    await phone.documents.save("d1", "note", "settled");
    await phone.engine.sync();
    await laptop.engine.sync();
    expect((await laptop.documents.get("d1"))?.conflicts).toHaveLength(0);
  });

  test("a failed push stays queued and is sent once", async () => {
    const server = fakeServer();
    let online = false;
    const flaky: RemoteStore = {
      pull: server.remote.pull,
      async push(versions) {
        await server.remote.push(versions);
        if (!online) throw new Error("connection lost after the request");
      },
    };
    const { documents, engine } = await device(flaky);
    await documents.save("d1", "note", "offline");
    expect(engine.sync()).rejects.toThrow("connection lost");
    await engine.sync().catch(() => {});
    expect(await documents.pending()).toHaveLength(1);
    online = true;
    await engine.sync();
    expect(await documents.pending()).toHaveLength(0);
    expect(server.rows).toHaveLength(1);
  });

  test("does nothing while signed out", async () => {
    const { engine } = await device(fakeServer().remote, { id: "" });
    expect(await engine.sync()).toEqual({ pushed: 0, pulled: 0 });
  });
});

describe("content", () => {
  const pack = { version: 2, chapters: [{ book: "b", number: 1, title: "T", verses: ["v"] }] };

  test("installs once and reads back", async () => {
    const db = createBunDriver();
    await migrate(db);
    const content = new LocalContent(db);
    await content.install(pack);
    await content.install({ version: 1, chapters: [] });
    expect(await content.listChapters()).toEqual([{ book: "b", number: 1, title: "T" }]);
    expect((await content.getChapter("b", 1))?.verses).toEqual(["v"]);
    expect(await content.getChapter("b", 2)).toBeNull();
  });
});

describe("push requests", () => {
  const version = (content: string) => ({ content }) as Version;

  test("splits by count and by size, and never drops a version", () => {
    expect(toRequests([])).toEqual([]);
    expect(toRequests(Array.from({ length: 51 }, () => version("a"))).map((r) => r.length)).toEqual(
      [50, 1],
    );
    const big = version("b".repeat(400_000));
    expect(toRequests([big, big, version("c")]).map((r) => r.length)).toEqual([1, 2]);
  });
});

describe("function remote", () => {
  // The same files the function's own tests use, so both sides agree on the format.
  const contract = (name: string) =>
    Bun.file(new URL(`../../../appwrite/contract/${name}.json`, import.meta.url)).json();

  function fakeFunctions(status: number, body: string) {
    const calls: { xpath?: string; body?: string }[] = [];
    const functions = {
      createExecution: async (params: { xpath?: string; body?: string }) => {
        calls.push(params);
        return { responseStatusCode: status, responseBody: body };
      },
    } as unknown as Parameters<typeof createFunctionRemote>[0];
    return { functions, calls };
  }

  test("sends and reads the agreed format", async () => {
    const push = await contract("push");
    const pull = await contract("pull");
    const sent = fakeFunctions(200, '{"accepted":1}');
    await createFunctionRemote(sent.functions).push(push.versions);
    expect(sent.calls[0]?.xpath).toBe("/sync/push");
    expect(JSON.parse(sent.calls[0]?.body ?? "")).toEqual(push);

    const got = fakeFunctions(200, JSON.stringify(pull));
    expect(await createFunctionRemote(got.functions).pull(0)).toEqual(pull);
    expect(got.calls[0]?.body).toBe('{"cursor":0}');
  });

  test("turns a refusal or a crash into an error with a code", async () => {
    const refused = fakeFunctions(400, '{"error":"too_large"}');
    expect(callApi(refused.functions, "/sync/push", {})).rejects.toMatchObject({
      status: 400,
      code: "too_large",
    });
    for (const body of ["<html>", "{}"]) {
      const crashed = fakeFunctions(500, body);
      expect(callApi(crashed.functions, "/sync/pull", {})).rejects.toMatchObject({
        code: "unknown",
      });
    }
  });
});
