import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Git, syncDev } from "../lib/sync.ts";

let folder = "";
afterEach(() => rmSync(folder, { recursive: true, force: true }));

const ENV = {
  ...process.env,
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "Test",
  GIT_AUTHOR_EMAIL: "test@example.org",
  GIT_COMMITTER_NAME: "Test",
  GIT_COMMITTER_EMAIL: "test@example.org",
};

function sh(cwd: string, ...args: string[]) {
  const done = Bun.spawnSync(["git", ...args], { cwd, env: ENV });
  return { ok: done.exitCode === 0, output: `${done.stdout}${done.stderr}` };
}

function must(cwd: string, ...args: string[]): string {
  const { ok, output } = sh(cwd, ...args);
  if (!ok) throw new Error(`git ${args.join(" ")}: ${output}`);
  return output.trim();
}

/** A remote with `main` and `dev`, a person's clone and the clone the workflow syncs in. */
function setUp() {
  folder = mkdtempSync(join(tmpdir(), "sync-"));
  const remote = join(folder, "remote.git");
  const person = join(folder, "person");
  must(folder, "init", "--bare", "--initial-branch=main", remote);
  must(folder, "clone", remote, person);
  commit(person, "start");
  must(person, "push", "origin", "HEAD:main", "HEAD:dev");
  const worker = join(folder, "worker");
  must(folder, "clone", remote, worker);
  const git: Git = async (...args) => sh(worker, ...args);
  return { remote, person, git };
}

function commit(cwd: string, name: string) {
  writeFileSync(join(cwd, name), name);
  must(cwd, "add", name);
  must(cwd, "commit", "-m", name);
}

/** New work on `dev`, as a merged pull request leaves it. */
function work(person: string, name: string) {
  must(person, "fetch", "origin");
  must(person, "checkout", "--detach", "origin/dev");
  commit(person, name);
  must(person, "push", "origin", "HEAD:dev");
}

/** What merging the release pull request does: a merge commit that only `main` has. */
function release(person: string) {
  must(person, "fetch", "origin");
  must(person, "checkout", "--detach", "origin/main");
  must(person, "merge", "--no-ff", "-m", "Release", "origin/dev");
  must(person, "push", "origin", "HEAD:main");
}

const sha = (remote: string, branch: string) => must(remote, "rev-parse", branch);
const tree = (remote: string, branch: string) => must(remote, "rev-parse", `${branch}^{tree}`);
const contains = (remote: string, branch: string, other: string) =>
  sh(remote, "merge-base", "--is-ancestor", other, branch).ok;

describe("sync", () => {
  test("moves dev up to the release", async () => {
    const { remote, person, git } = setUp();
    work(person, "a");
    release(person);
    expect(await syncDev(git)).toBe("fast-forward");
    expect(sha(remote, "dev")).toBe(sha(remote, "main"));
  });

  test("merges the release into dev when work arrived in between", async () => {
    const { remote, person, git } = setUp();
    work(person, "a");
    release(person);
    work(person, "b");
    const before = tree(remote, "dev");
    const main = sha(remote, "main");
    expect(await syncDev(git)).toBe("merge");
    expect(contains(remote, "dev", "main")).toBe(true);
    // Nothing but the history changes, and main is left alone.
    expect(tree(remote, "dev")).toBe(before);
    expect(sha(remote, "main")).toBe(main);
    expect(must(remote, "log", "-1", "--format=%s", "dev")).toBe(
      "Merge main into dev after the release",
    );
  });

  test("leaves a dev alone that already contains main", async () => {
    const { remote, person, git } = setUp();
    work(person, "a");
    const before = sha(remote, "dev");
    expect(await syncDev(git)).toBe("level");
    expect(sha(remote, "dev")).toBe(before);
  });

  test("tries again when dev moved while it worked", async () => {
    const { remote, person, git } = setUp();
    work(person, "a");
    release(person);
    let raced = false;
    const racing: Git = async (...args) => {
      if (args[0] === "push" && !raced) {
        raced = true;
        work(person, "b");
      }
      return git(...args);
    };
    expect(await syncDev(racing)).toBe("merge");
    expect(contains(remote, "dev", "main")).toBe(true);
    expect(must(remote, "show", "dev:b")).toBe("b");
  });

  test("gives up, loudly, when dev cannot be pushed", async () => {
    const { person, git } = setUp();
    work(person, "a");
    release(person);
    let pushes = 0;
    const refused: Git = async (...args) => {
      if (args[0] !== "push") return git(...args);
      pushes++;
      return { ok: false, output: "protected branch" };
    };
    await expect(syncDev(refused)).rejects.toThrow("Cannot push dev: protected branch");
    expect(pushes).toBe(3);
  });

  test("says which git command failed", async () => {
    const broken: Git = async () => ({ ok: false, output: "no remote" });
    await expect(syncDev(broken)).rejects.toThrow("git fetch");
  });
});
