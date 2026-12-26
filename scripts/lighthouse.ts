/**
 * Performance, accessibility, best practices and SEO, the checks behind PageSpeed Insights. Only
 * for public pages: private ones are excluded from search on purpose.
 *   bun scripts/lighthouse.ts http://localhost:3101 / /docs
 * CHROMIUM_PATH picks the browser. Exits with 1 when a budget is missed.
 */
import { launch } from "chrome-launcher";
import lighthouse from "lighthouse";
import { BUDGETS, type Category, failures, type Scores, summary } from "./lib/budgets.ts";

const RUNS = 3;
const [base, ...paths] = process.argv.slice(2);
if (!base) throw new Error("Usage: bun scripts/lighthouse.ts <base URL> [path …]");

const chrome = await launch({
  chromePath: process.env.CHROMIUM_PATH || undefined,
  chromeFlags: ["--headless=new", "--no-sandbox"],
});

let failed = false;
try {
  for (const path of paths.length ? paths : ["/"]) {
    const url = new URL(path, base).href;
    const runs: Scores[] = [];
    for (let run = 0; run < RUNS; run++) {
      const result = await lighthouse(url, {
        port: chrome.port,
        output: "json",
        logLevel: "error",
        onlyCategories: Object.keys(BUDGETS),
      });
      const categories = result?.lhr.categories ?? {};
      runs.push(
        Object.fromEntries(
          (Object.keys(BUDGETS) as Category[]).map((id) => [id, categories[id]?.score ?? 0]),
        ),
      );
    }
    const missed = failures(runs);
    failed ||= missed.length > 0;
    console.log(`${missed.length ? "✘" : "✓"} ${url} (${summary(runs)})`);
    for (const line of missed) console.log(`  ${line}`);
  }
} finally {
  chrome.kill();
}
process.exit(failed ? 1 : 0);
