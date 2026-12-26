import { describe, expect, test } from "bun:test";
import type { Version } from "@repo/core";
import { AppwriteException } from "appwrite";
import { createAppwriteRemote } from "../src/appwrite.ts";
import {
  DocumentStore,
  LocalContent,
  migrate,
  type RemoteStore,
  Settings,
  SyncEngine,
} from "../src/index.ts";
import { createBunDriver } from "./bun-driver.ts";

/** In-memory server with a page size of two, to exercise paging. */
function fakeServer() {
  const rows: { version: Version; receivedAt: number }[] = [];
  let clock = 1_000_000;
  const remote: RemoteStore = {
    async push(version) {
      if (!rows.some((r) => r.version.id === version.id)) {
        rows.push({ version, receivedAt: clock++ });
      }
    },
    async pull(since, after) {
      const all = rows.filter((r) => r.receivedAt >= since);
      const start = after ? all.findIndex((r) => r.version.id === after) + 1 : 0;
      const page = all.slice(start, start + 2);
      return {
        versions: page.map((r) => r.version),
        receivedAt: page.at(-1)?.receivedAt ?? 0,
        next: page.length === 2 ? (page[1]?.version.id ?? null) : null,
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
      async push(version) {
        await server.remote.push(version);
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

describe("appwrite adapter", () => {
  const version: Version = {
    id: "v1",
    documentId: "d",
    kind: "note",
    parentId: null,
    mergeParentId: null,
    ownerId: "u1",
    content: "c",
    deleted: false,
    deviceId: "x",
    createdAt: 5,
  };

  test("treats an existing row as success and reports other errors", async () => {
    let code = 409;
    const remote = createAppwriteRemote({
      createRow: async () => {
        throw new AppwriteException("no", code);
      },
      listRows: async () => ({ total: 0, rows: [] }),
    } as never);
    await remote.push(version);
    code = 500;
    expect(remote.push(version)).rejects.toThrow("no");
    expect(await remote.pull(0, null)).toEqual({ versions: [], receivedAt: 0, next: null });
  });

  test("maps rows back to versions", async () => {
    let sent: Record<string, unknown> = {};
    const remote = createAppwriteRemote({
      createRow: async (args: Record<string, unknown>) => {
        sent = args;
      },
      listRows: async () => {
        const { id: _, createdAt, ...data } = version;
        const row = { ...data, clientCreatedAt: createdAt, $createdAt: "2026-01-01T00:00:00Z" };
        return {
          total: 100,
          rows: Array.from({ length: 100 }, (_, i) => ({ ...row, $id: `r${i}` })),
        };
      },
    } as never);
    await remote.push(version);
    expect(sent.rowId).toBe("v1");
    expect(sent.permissions).toEqual(['read("user:u1")', 'delete("user:u1")']);
    const page = await remote.pull(0, "r0");
    expect(page.next).toBe("r99");
    expect(page.versions[0]).toEqual({ ...version, id: "r0" });
  });
});
