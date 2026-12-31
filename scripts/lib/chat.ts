/** One request to an OpenAI-compatible service, for the AI review and for placing issues. */
import { failure, waitSeconds } from "./review.ts";

export interface Completion {
  model?: string;
  choices?: { message?: { content?: string } }[];
  error?: { message?: string };
}

const ATTEMPTS = 3;
const MAX_WAIT_S = 90;
/**
 * How long one answer may take, waits and retries included. Four in a row (the first two reviewers,
 * the reserve, their discussion, Claude) stay within the review job's timeout.
 */
export const ANSWER_MS = 8 * 60_000;

/** The network and the clock, passed in so that tests need neither. */
export interface Wire {
  readonly request: typeof fetch;
  readonly sleep: (ms: number) => Promise<unknown>;
}

const wire: Wire = { request: fetch, sleep: Bun.sleep };

/** A chat completion; waits out the per-minute limit of the service. */
export async function chat(
  service: string,
  url: string,
  key: string,
  body: object,
  { request, sleep }: Wire = wire,
): Promise<Completion> {
  const deadline = Date.now() + ANSWER_MS;
  for (let attempt = 1; ; attempt++) {
    const response = await request(url, {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())),
      body: JSON.stringify(body),
    });
    const answer = await response.text();
    if (response.ok) {
      const data = JSON.parse(answer) as Completion;
      // A provider can fail after the status line was sent.
      if (data.error) throw new Error(failure(service, response.status, answer));
      return data;
    }
    // The per-minute limit resets quickly, so waiting is enough; a used-up quota does not.
    const wait = waitSeconds(response.status, response.headers.get("retry-after"), MAX_WAIT_S);
    if (wait === null || attempt === ATTEMPTS || Date.now() + wait * 1000 >= deadline) {
      throw new Error(failure(service, response.status, answer));
    }
    await sleep(wait * 1000);
  }
}
