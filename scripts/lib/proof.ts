/**
 * The results of `verify.yml` (specs/0140). Its checks run from main on the code of a pull request,
 * and only the GitHub App of this repository writes what came out: every workflow reports as
 * GitHub Actions, so a status of that name alone would prove nothing.
 */
import { createSign } from "node:crypto";
import type { GitHub } from "./github.ts";

/** The names the branch rules require. */
const NAMES = { checks: "approval", gate: "gate" } as const;

export type JobResult = "success" | "failure" | "cancelled" | "skipped";

export interface ProofStatus {
  readonly context: string;
  readonly state: "success" | "failure" | "error";
}

/**
 * A skipped part was not asked for in this run, so what an earlier run said about it stays. What
 * did not pass comes first: should writing stop half way, no old success hides a new failure.
 */
export function proofStatuses(
  needs: Readonly<Record<string, { result: JobResult }>>,
): ProofStatus[] {
  const statuses = Object.entries(NAMES).flatMap(([job, context]) => {
    const result = needs[job]?.result;
    if (!result || result === "skipped") return [];
    return [{ context, state: result === "cancelled" ? ("error" as const) : result }];
  });
  return statuses.sort((a, b) => Number(a.state === "success") - Number(b.state === "success"));
}

interface Pull {
  readonly number: number;
  readonly state: string;
  readonly base: { readonly ref: string };
  readonly head: { readonly sha: string; readonly repo: { readonly full_name: string } | null };
}

/**
 * The open pull requests into dev whose newest commit is `sha`. A status belongs to a commit, so
 * with more than one the gate could pass one on the text of another: then neither passes. A fork is
 * left out: a person reviews it and pushes it to a branch of this repository.
 */
export async function pullsFor(github: GitHub, sha: string): Promise<number[]> {
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error(`Not a commit: ${sha}`);
  const pulls = await github.all<Pull>(`commits/${sha}/pulls`);
  return pulls
    .filter(
      (pull) =>
        pull.state === "open" &&
        pull.base.ref === "dev" &&
        pull.head.sha === sha &&
        pull.head.repo?.full_name === github.repo,
    )
    .map((pull) => pull.number);
}

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

/** GitHub accepts a token of an app for ten minutes and allows for clocks that differ a little. */
const CLOCK_DRIFT_SECONDS = 60;
const LIFETIME_SECONDS = 540;

/** The signed claim "I am this app", as GitHub asks for it (RS256). */
export function appToken(appId: string, privateKey: string, now: number): string {
  const seconds = Math.floor(now / 1000);
  const claim = `${encode({ alg: "RS256", typ: "JWT" })}.${encode({
    iat: seconds - CLOCK_DRIFT_SECONDS,
    exp: seconds + LIFETIME_SECONDS,
    iss: appId,
  })}`;
  const signature = createSign("RSA-SHA256").update(claim).sign(privateKey).toString("base64url");
  return `${claim}.${signature}`;
}

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

/** A token that may only write statuses of this one repository, for about an hour. */
export async function statusToken(
  fetch: Fetch,
  apiUrl: string,
  repo: string,
  jwt: string,
): Promise<string> {
  const call = async <T>(path: string, init: RequestInit = {}): Promise<T> => {
    const response = await fetch(`${apiUrl}/${path}`, {
      ...init,
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${jwt}`,
        "content-type": "application/json",
      },
    });
    // The body may name the key or the app, so only the status reaches the log.
    if (!response.ok) throw new Error(`GitHub refused ${path}: HTTP ${response.status}`);
    return (await response.json()) as T;
  };
  const { id } = await call<{ id: number }>(`repos/${repo}/installation`);
  // What the token is narrowed to: this repository, and writing statuses only.
  const narrowed = {
    repositories: [repo.slice(repo.indexOf("/") + 1)],
    permissions: { statuses: "write" },
  };
  const { token } = await call<{ token: string }>(`app/installations/${id}/access_tokens`, {
    method: "POST",
    body: JSON.stringify(narrowed),
  });
  return token;
}

/** A status that a run on a branch worked out and a job of `main` writes again as the App. */
export interface Relayed {
  readonly sha: string;
  readonly context: string;
  readonly state: string;
  readonly description?: string;
}

const STATES: readonly string[] = ["success", "failure", "error", "pending"];

/** Checks what another job handed over: only commits, known states and the contexts it may say. */
export function relayed(json: string, contexts: readonly string[]): Relayed[] {
  return (JSON.parse(json) as Relayed[]).map(({ sha, context, state, description }) => {
    if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error(`Not a commit: ${sha}`);
    if (!contexts.includes(context)) throw new Error(`Not a status of this job: ${context}`);
    if (!STATES.includes(state)) throw new Error(`Not a state: ${state}`);
    return { sha, context, state, description };
  });
}
