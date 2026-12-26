import { afterEach, describe, expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";

const script = resolve(import.meta.dir, "../../.github/scripts/android-test.sh");
const lost = "maestro.android.DeviceServerDiedException: device offline";
const failedCheck = "Assertion is false: Saved is visible";

interface Attempt {
  output: string;
  code: number;
}

let folder = "";
afterEach(() => rmSync(folder, { recursive: true, force: true }));

function put(path: string, text: string) {
  const file = join(folder, path);
  mkdirSync(resolve(file, ".."), { recursive: true });
  writeFileSync(file, text);
  chmodSync(file, 0o755);
}

// The script with a stand-in for the emulator and for Maestro, which answers attempt by attempt.
function run(...attempts: Attempt[]) {
  folder = mkdtempSync(join(tmpdir(), "android-test-"));
  put("apps/app/src-tauri/gen/android/app/build/outputs/apk/app.apk", "");
  put("apps/app/src-tauri/tauri.conf.json", '{"identifier":"org.example.app"}');
  put("bin/adb", "#!/usr/bin/env bash\nexit 0\n");
  put(
    "bin/maestro",
    '#!/usr/bin/env bash\necho run >>calls\nn=$(wc -l <calls)\ncat "out-$n"\nexit "$(cat "code-$n")"\n',
  );
  for (const [index, attempt] of attempts.entries()) {
    put(`out-${index + 1}`, attempt.output);
    put(`code-${index + 1}`, String(attempt.code));
  }
  const done = Bun.spawnSync(["bash", script], {
    cwd: folder,
    env: { ...process.env, PATH: `${join(folder, "bin")}${delimiter}${process.env.PATH}` },
  });
  const calls = readFileSync(join(folder, "calls"), "utf8").trim().split("\n").length;
  return { code: done.exitCode, calls };
}

// The script runs on GitHub's Linux runners; bash and jq are not on every developer's machine.
describe.skipIf(process.platform === "win32")("the Android live test", () => {
  test("runs once when it passes", () => {
    expect(run({ output: "1/1 Flow Passed", code: 0 })).toEqual({ code: 0, calls: 1 });
  });

  test("runs once more after adb lost the emulator", () => {
    const result = run({ output: lost, code: 1 }, { output: "1/1 Flow Passed", code: 0 });
    expect(result).toEqual({ code: 0, calls: 2 });
  });

  test("does not run again after a failed check", () => {
    const result = run({ output: failedCheck, code: 1 }, { output: "1/1 Flow Passed", code: 0 });
    expect(result).toEqual({ code: 1, calls: 1 });
  });

  test("gives up when the emulator is lost twice", () => {
    const result = run({ output: lost, code: 1 }, { output: lost, code: 1 });
    expect(result).toEqual({ code: 1, calls: 2 });
  });
});
