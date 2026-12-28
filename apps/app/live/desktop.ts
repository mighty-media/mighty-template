/**
 * Drives the desktop app through WebDriver: it starts, shows its pages, saves the profile name and
 * still has it after a restart. Needs `tauri-driver` listening on port 4444.
 *
 *   bun apps/app/live/desktop.ts <path to the app binary>
 *
 * Plain WebDriver calls instead of a client library: a handful of requests do not justify one.
 */

const DRIVER = process.env.WEBDRIVER_URL || "http://127.0.0.1:4444";
/** The key under which WebDriver returns element ids, fixed by its standard. */
const ELEMENT = "element-6066-11e4-a52e-4f735466cecf";
const WAIT_MS = 30_000;
const POLL_MS = 250;

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(DRIVER + path, {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const { value } = await response.json();
  if (!response.ok) throw new Error(`${method} ${path}: ${value?.message ?? response.status}`);
  return value as T;
}

/** Repeats `check` until it returns a value: the app needs a moment to start and to render. */
async function until<T>(what: string, check: () => Promise<T | undefined>): Promise<T> {
  const end = Date.now() + WAIT_MS;
  for (;;) {
    const value = await check().catch(() => undefined);
    if (value !== undefined) return value;
    if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`);
    await Bun.sleep(POLL_MS);
  }
}

async function open(application: string) {
  const { sessionId } = await request<{ sessionId: string }>("POST", "/session", {
    capabilities: { alwaysMatch: { "tauri:options": { application } } },
  });
  const base = `/session/${sessionId}`;

  const find = (xpath: string) =>
    until(xpath, async () => {
      const found = await request<Record<string, string>[]>("POST", `${base}/elements`, {
        using: "xpath",
        value: xpath,
      });
      return found[0]?.[ELEMENT];
    });
  const run = <T>(script: string) =>
    request<T>("POST", `${base}/execute/sync`, { script, args: [] });

  return {
    find,
    run,
    click: async (xpath: string) =>
      request("POST", `${base}/element/${await find(xpath)}/click`, {}),
    type: async (xpath: string, text: string) =>
      request("POST", `${base}/element/${await find(xpath)}/value`, { text }),
    screenshot: () => request<string>("GET", `${base}/screenshot`),
    close: () => request("DELETE", base),
  };
}

type App = Awaited<ReturnType<typeof open>>;

const heading = (title: string) => `//h1[normalize-space()='${title}']`;
// By its purpose: the label around it is a translated text, not an attribute to look for.
const nameField = "//input[@autocomplete='name']";
const nameInput = `document.querySelector("input[autocomplete='name']")`;

/** The start page first: it proves that the app renders and navigates. */
async function openSettings(app: App) {
  await app.find("//h2[normalize-space()='Your app starts here']");
  await app.click("//nav//a[@href='/settings']");
  await app.find(heading("Settings"));
  await app.find(nameField);
}

const savedName = (app: App) => app.run<string>(`return ${nameInput}.value`);

async function main(application: string) {
  const name = `Restart ${Date.now()}`;
  let app = await open(application);
  try {
    await openSettings(app);
    // Typing replaces the selection: the field may hold a name from an earlier run.
    await app.run(`const field = ${nameInput}; field.focus(); field.select();`);
    await app.type(nameField, name);
    await app.click("//button[normalize-space()='Save']");
    await app.find("//p[@role='status' and normalize-space()='Saved']");
    await app.close();

    app = await open(application);
    await openSettings(app);
    await until("the name after a restart", async () =>
      (await savedName(app)) === name ? true : undefined,
    );
    console.log("✓ the app starts, saves data and keeps it across a restart");
  } catch (error) {
    const shot = await app.screenshot().catch(() => null);
    if (shot) await Bun.write("test-results/desktop.png", Buffer.from(shot, "base64"));
    throw error;
  } finally {
    await app.close().catch(() => {});
  }
}

const application = process.argv[2];
if (!application) throw new Error("Usage: bun apps/app/live/desktop.ts <app binary>");
await main(application);

// Without imports or exports TypeScript would not treat the file as a module.
export {};
