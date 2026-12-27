/**
 * The GitHub API calls of the pipeline, through the `gh` CLI that every runner has. The command
 * runner is passed in, so that the logic is tested without a network.
 */

export interface Answer {
  readonly code: number;
  readonly out: string;
  readonly err: string;
}

export type Run = (args: readonly string[], input?: string) => Promise<Answer>;

/**
 * Runs `<command> api …`; only tests pass another command than `gh`. `env` adds variables, for
 * example another token for the few calls that need more rights than the workflow's own.
 */
export const commandRunner =
  (command: string, env: Readonly<Record<string, string>> = {}): Run =>
  async (args, input) => {
    const child = Bun.spawn([command, "api", ...args], {
      env: { ...process.env, ...env },
      stdin: input === undefined ? "ignore" : new TextEncoder().encode(input),
      stdout: "pipe",
      stderr: "pipe",
    });
    const [out, err, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    return { code, out, err };
  };

const PAGE = 100;

export function github(repo: string, run: Run = commandRunner("gh")) {
  /** Paths are inside the repository (empty is the repository); a leading slash leaves it. */
  const path = (suffix: string) => {
    if (suffix.startsWith("/")) return suffix.slice(1);
    return suffix ? `repos/${repo}/${suffix}` : `repos/${repo}`;
  };

  async function call(args: readonly string[], input?: string): Promise<string> {
    const answer = await run(args, input);
    if (answer.code !== 0) throw new Error(`gh api ${args.join(" ")}: ${answer.err.trim()}`);
    return answer.out;
  }

  const get = async <T>(suffix: string): Promise<T> => JSON.parse(await call([path(suffix)]));

  return {
    repo,
    get,

    /** Every page of a list, or of the list under `key` in each answer. */
    async all<T>(suffix: string, key?: string): Promise<T[]> {
      const items: T[] = [];
      const separator = suffix.includes("?") ? "&" : "?";
      for (let page = 1; ; page++) {
        const answer = await get<T[] | Record<string, T[]>>(
          `${suffix}${separator}per_page=${PAGE}&page=${page}`,
        );
        const batch = Array.isArray(answer) ? answer : (answer[key ?? ""] ?? []);
        items.push(...batch);
        if (batch.length < PAGE) return items;
      }
    },

    /** A file's content at a ref, `null` when it does not exist there. */
    async file(file: string, ref: string): Promise<string | null> {
      const args = ["-H", "Accept: application/vnd.github.raw+json"];
      const answer = await run([...args, path(`contents/${file}?ref=${ref}`)]);
      if (answer.code === 0) return answer.out;
      if (answer.err.includes("HTTP 404")) return null;
      throw new Error(`Reading ${file} at ${ref}: ${answer.err.trim()}`);
    },

    /** The unified diff of a pull request. */
    diff: (pull: number) =>
      call(["-H", "Accept: application/vnd.github.diff", path(`pulls/${pull}`)]),

    /** One GraphQL query or mutation; GraphQL errors throw. */
    async graphql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
      const out = await call(["graphql", "--input", "-"], JSON.stringify({ query, variables }));
      return (JSON.parse(out) as { data: T }).data;
    },

    /** Removes what is at `suffix`; the answer has no content. */
    async remove(suffix: string): Promise<void> {
      await call(["-X", "DELETE", path(suffix)]);
    },

    async send<T = unknown>(
      method: "POST" | "PATCH" | "PUT",
      suffix: string,
      body: unknown,
    ): Promise<T> {
      const out = await call(["-X", method, path(suffix), "--input", "-"], JSON.stringify(body));
      // Some calls answer without content.
      return (out.trim() ? JSON.parse(out) : undefined) as T;
    },
  };
}

export type GitHub = ReturnType<typeof github>;
