/**
 * Browser SQLite that works with several tabs.
 *
 * OPFS allows exactly one open handle per database. The tabs therefore elect a leader with the
 * Web Locks API; the leader runs the worker and answers the others over a BroadcastChannel.
 * When the leader tab closes, the lock passes on and unanswered requests are sent again.
 */
import type { SqlDriver, SqlValue, Statement } from "../driver.ts";
import type { Request, Response } from "./protocol.ts";

type Message =
  | { type: "request"; id: string; request: Request }
  | { type: "response"; id: string; response: Response }
  | { type: "leader"; persistent: boolean }
  | { type: "who-leads" };

export interface WebDriver extends SqlDriver {
  /** `false` when the browser offers no durable storage. */
  persistent(): Promise<boolean>;
}

export function createWebDriver(name = "app-db"): WebDriver {
  const channel = new BroadcastChannel(name);
  const waiting = new Map<string, { request: Request; done: (response: Response) => void }>();
  let local: ((request: Request) => Promise<Response>) | null = null;
  let persistentValue = false;
  let announce: (persistent: boolean) => void;
  const persistent = new Promise<boolean>((resolve) => {
    announce = resolve;
  });

  channel.onmessage = async ({ data }: MessageEvent<Message>) => {
    if (data.type === "request" && local) {
      const response = await local(data.request);
      channel.postMessage({ type: "response", id: data.id, response } satisfies Message);
    } else if (data.type === "response") {
      waiting.get(data.id)?.done(data.response);
    } else if (data.type === "who-leads" && local) {
      channel.postMessage({ type: "leader", persistent: persistentValue } satisfies Message);
    } else if (data.type === "leader") {
      announce(data.persistent);
      for (const [id, { request }] of waiting) {
        channel.postMessage({ type: "request", id, request } satisfies Message);
      }
    }
  };
  channel.postMessage({ type: "who-leads" } satisfies Message);

  // The lock is held until the tab closes.
  void navigator.locks.request(`${name}-leader`, async () => {
    const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    const calls = new Map<number, (response: Response) => void>();
    let nextId = 0;
    await new Promise<void>((ready) => {
      worker.onmessage = ({ data }) => {
        if (data.ready) {
          persistentValue = data.persistent;
          ready();
        } else {
          calls.get(data.id)?.(data.response);
          calls.delete(data.id);
        }
      };
    });
    local = (request) =>
      new Promise((resolve) => {
        const id = nextId++;
        calls.set(id, resolve);
        worker.postMessage({ id, request });
      });
    announce(persistentValue);
    channel.postMessage({ type: "leader", persistent: persistentValue } satisfies Message);
    // Requests of this tab that were waiting for the previous leader.
    for (const { request, done } of [...waiting.values()]) void local(request).then(done);
    await new Promise<never>(() => {});
  });

  async function send<Row>(request: Request): Promise<Row[]> {
    const response = await new Promise<Response>((resolve) => {
      const id = crypto.randomUUID();
      const done = (value: Response) => {
        waiting.delete(id);
        resolve(value);
      };
      if (local) void local(request).then(done);
      else {
        waiting.set(id, { request, done });
        channel.postMessage({ type: "request", id, request } satisfies Message);
      }
    });
    if (!response.ok) throw new Error(response.error);
    return response.rows as Row[];
  }

  return {
    query: <Row>(sql: string, params: readonly SqlValue[] = []) =>
      send<Row>({ op: "query", sql, params }),
    batch: async (statements: readonly Statement[]) => {
      await send({ op: "batch", statements });
    },
    persistent: () => persistent,
  };
}
