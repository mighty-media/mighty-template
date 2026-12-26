/**
 * Builds the app, then builds it again with the finished service worker.
 *
 * Why twice: the worker must know every hashed file name and the app shell, which only exist after
 * a build, and the server only serves public files that were there when it was built.
 */
import { fileURLToPath } from "node:url";
import { $, Glob } from "bun";

// Not `.pathname`: on Windows that starts with a slash before the drive letter.
const app = fileURLToPath(new URL("..", import.meta.url));
const worker = `${app}public/sw.js`;
const vite = () => $`vite build`.cwd(app);

await Bun.file(worker)
  .delete()
  .catch(() => {});
await vite();

// The native app ships its files itself and needs no service worker.
if (!process.env.TAURI_ENV_PLATFORM) {
  const output = `${app}.output/public/`;
  const files = [...new Glob("**/*").scanSync(output)]
    .filter((file) => file !== "_shell.html" && file !== "robots.txt")
    // Source maps are for developers, and compressed copies are picked by the server itself.
    .filter((file) => !/\.(map|gz|br|zst)$/.test(file))
    // Fonts of other alphabets load when a page needs them, instead of on every first visit.
    .filter((file) => !/-(cyrillic(-ext)?|greek(-ext)?|vietnamese)-.*\.woff2$/.test(file))
    // Windows lists paths with backslashes; the worker compares them with URLs.
    .map((file) => `/${file.replaceAll("\\", "/")}`)
    .sort();
  const shell = await Bun.file(`${output}_shell.html`).text();
  const hash = new Bun.CryptoHasher("sha256").update(shell);
  for (const file of files) hash.update(await Bun.file(`${output}${file.slice(1)}`).bytes());

  // Replacer functions, because "$" sequences in the values must stay as they are.
  const source = (await Bun.file(`${app}scripts/sw.template.js`).text())
    .replace(
      'const VERSION = "dev";',
      () => `const VERSION = "${hash.digest("hex").slice(0, 16)}";`,
    )
    .replace("const PRECACHE = [];", () => `const PRECACHE = ${JSON.stringify(files)};`)
    .replace('const SHELL = "";', () => `const SHELL = ${JSON.stringify(shell)};`);
  await Bun.write(worker, source);
  console.log(`Precaching ${files.length} files`);
  await vite();
}
