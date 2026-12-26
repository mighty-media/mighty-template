/** The server side of sync: the `api` Appwrite Function in front of PostgreSQL. */
import type { Version } from "@repo/core";
import { ExecutionMethod, type Functions } from "appwrite";
import type { RemotePage, RemoteStore } from "./sync.ts";

export const FUNCTION_ID = "api";

/** A refused or failed call. `code` is one of the fixed codes of the function. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`api: ${status} ${code}`);
    this.name = "ApiError";
  }
}

export async function callApi<Answer>(
  functions: Pick<Functions, "createExecution">,
  path: string,
  body: unknown,
): Promise<Answer> {
  const execution = await functions.createExecution({
    functionId: FUNCTION_ID,
    xpath: path,
    method: ExecutionMethod.POST,
    body: JSON.stringify(body),
  });
  const { responseStatusCode: status, responseBody } = execution;
  if (status !== 200) throw new ApiError(status, errorCode(responseBody));
  return JSON.parse(responseBody) as Answer;
}

/** A crashed or timed out function answers with something that is not our JSON. */
function errorCode(body: string): string {
  try {
    return String(JSON.parse(body).error ?? "unknown");
  } catch {
    return "unknown";
  }
}

export function createFunctionRemote(functions: Pick<Functions, "createExecution">): RemoteStore {
  return {
    async push(versions: readonly Version[]) {
      await callApi(functions, "/sync/push", { versions });
    },
    pull: (cursor: number) => callApi<RemotePage>(functions, "/sync/pull", { cursor }),
  };
}
