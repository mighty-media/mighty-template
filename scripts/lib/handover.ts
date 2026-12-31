/**
 * Hands statuses to the job of the same workflow that writes them as the App (specs/0140): each
 * call writes the whole list so far as the step output `statuses`, and the last one counts. Call it
 * once with many where many are known: the output of a job is limited.
 */
import { appendFile } from "node:fs/promises";
import type { Relayed } from "./proof.ts";

export function handover(
  file = process.env.GITHUB_OUTPUT,
): (...statuses: Relayed[]) => Promise<void> {
  const all: Relayed[] = [];
  return async (...statuses) => {
    all.push(...statuses);
    if (file && all.length) await appendFile(file, `statuses=${JSON.stringify(all)}\n`);
  };
}
