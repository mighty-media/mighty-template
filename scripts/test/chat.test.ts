import { describe, expect, test } from "bun:test";
import { chat } from "../lib/chat.ts";

function wire(...answers: Response[]) {
  const waits: number[] = [];
  const request = (async () => answers.shift() as Response) as unknown as typeof fetch;
  return { waits, request, sleep: async (ms: number) => waits.push(ms) };
}

const ok = () => new Response(JSON.stringify({ choices: [{ message: { content: "yes" } }] }));
const busy = () => new Response("", { status: 429, headers: { "retry-after": "2" } });

describe("chat", () => {
  test("returns the completion, after waiting out a per-minute limit", async () => {
    const net = wire(busy(), ok());
    const data = await chat("Groq", "https://example.com", "key", {}, net);
    expect(data.choices?.[0]?.message?.content).toBe("yes");
    expect(net.waits).toEqual([2000]);
  });

  test("throws for a refusal and for an error inside a good answer", async () => {
    const refused = wire(new Response("no", { status: 401 }));
    await expect(chat("Groq", "https://example.com", "key", {}, refused)).rejects.toThrow("401");
    const failed = wire(new Response('{"error":{"message":"down"}}'));
    await expect(chat("Groq", "https://example.com", "key", {}, failed)).rejects.toThrow("Groq");
    const tired = wire(busy(), busy(), busy());
    await expect(chat("Groq", "https://example.com", "key", {}, tired)).rejects.toThrow("429");
  });
});
