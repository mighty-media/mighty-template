/**
 * Keeps `dev` level with `main` (specs/0058). A release merge makes a commit that only `main`
 * has; bringing it into `dev` right away means that nobody ever merges back by hand. Only `dev`
 * is written, `main` stays as the release left it.
 */

/** Runs git in the checkout; never throws, so that a refusal can be handled. */
export type Git = (...args: string[]) => Promise<{ ok: boolean; output: string }>;

export type Synced = "level" | "fast-forward" | "merge";

/** A push loses when `dev` moved in between; after that the next try starts from the new `dev`. */
const ATTEMPTS = 3;
const MESSAGE = "Merge main into dev after the release";
const BOT = [
  "-c",
  "user.name=github-actions[bot]",
  "-c",
  "user.email=41898282+github-actions[bot]@users.noreply.github.com",
];

export async function syncDev(git: Git): Promise<Synced> {
  const run = async (...args: string[]) => {
    const { ok, output } = await git(...args);
    if (!ok) throw new Error(`git ${args.join(" ")} failed: ${output.trim()}`);
  };
  const contains = async (commit: string, other: string) =>
    (await git("merge-base", "--is-ancestor", other, commit)).ok;

  for (let attempt = 1; ; attempt++) {
    await run(
      "fetch",
      "--no-tags",
      "origin",
      "+refs/heads/main:refs/remotes/origin/main",
      "+refs/heads/dev:refs/remotes/origin/dev",
    );
    if (await contains("origin/dev", "origin/main")) return "level";
    // Without new work on dev, it only has to move up to main. Else both are merged.
    const forward = await contains("origin/main", "origin/dev");
    if (!forward) {
      await run("checkout", "--detach", "origin/dev");
      await run(...BOT, "merge", "--no-ff", "-m", MESSAGE, "origin/main");
    }
    const target = forward ? "origin/main" : "HEAD";
    const push = await git("push", "origin", `${target}:refs/heads/dev`);
    if (push.ok) return forward ? "fast-forward" : "merge";
    if (attempt === ATTEMPTS) throw new Error(`Cannot push dev: ${push.output.trim()}`);
  }
}
