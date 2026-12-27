/**
 * GitHub starts no workflow for what its own workflow token did. So when the pipeline merges into
 * dev itself, it starts what "push" and the closed pull request would have started. Mergify is an
 * app of its own: its merges start them as usual.
 */
import type { GitHub } from "./github.ts";

interface Start {
  readonly workflow: string;
  readonly inputs?: Readonly<Record<string, string>>;
}

/** A workflow that runs on a push to dev or on a merged pull request belongs in this list. */
export const startedAfterMerge = (pull: number): readonly Start[] => [
  { workflow: "ci.yml" },
  { workflow: "live.yml" },
  // Closes the issues of the pull request, which gets no event to read them from.
  { workflow: "board.yml", inputs: { pr: String(pull) } },
];

export async function startAfterMerge(api: GitHub, pull: number): Promise<void> {
  for (const { workflow, inputs } of startedAfterMerge(pull)) {
    await api
      .send("POST", `actions/workflows/${workflow}/dispatches`, { ref: "dev", inputs })
      .catch((error: Error) =>
        console.log(`::warning::${workflow} was not started: ${error.message}`),
      );
  }
}

export interface MergedPull {
  readonly number: number;
  readonly draft: boolean;
  readonly merged: boolean;
  readonly body: string | null;
  readonly merge_commit_sha: string | null;
  readonly base: { readonly ref: string };
}

/**
 * The pull request a board run was started for, or `null` when it was not merged into dev. Anyone
 * who may start the run types the number, so it is checked before it becomes part of a path.
 */
export async function mergedPull(api: GitHub, number: string): Promise<MergedPull | null> {
  if (!/^[1-9]\d*$/.test(number)) throw new Error(`Not a pull request number: ${number}`);
  const pull = await api.get<MergedPull>(`pulls/${number}`);
  return pull.merged && pull.base.ref === "dev" ? pull : null;
}
