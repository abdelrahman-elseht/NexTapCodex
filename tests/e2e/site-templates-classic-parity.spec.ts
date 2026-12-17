// Classic parity: captures the classic guest page (screenshots, rendered HTML, slow-3G first paint) into TPL_CAPTURE_DIR so the
// same spec can run on the template branch and on the base commit 25e413a, then tests/e2e/site-templates-compare.mjs compares the
// two folders (0 differing pixels, first-paint medians within 5 %). The spec itself asserts only what is true on any tree.
// Branch: set TPL_CAPTURE_DIR=E:/nextap-evidence/templates-s6b/capture-branch and run this file on a fresh worker (no template picked).
// Base:   copy this one file into a temporary worktree of 25e413a (it imports only Playwright), set TPL_CAPTURE_DIR=.../capture-base, run it.
// Then:   node tests/e2e/site-templates-compare.mjs <capture-base> <capture-branch> <result.json>   (png-pixels.mjs must sit next to it)
// Run: npx.cmd playwright test -c tests/e2e/playwright.config.ts tests/e2e/site-templates-classic-parity.spec.ts --project=desktop-chromium --workers=1
import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

const CAPTURE = process.env.TPL_CAPTURE_DIR ?? "E:/nextap-evidence/templates-s6b/capture-branch";
const WORKER = "http://127.0.0.1:8787";
const SLUG = "synthetic-profile";
const RUNS = 5;
// Slow 3G as the owner defines it: 400 kbps down, 400 ms round trip, plus 4x CPU slowdown.
const SLOW_3G = { offline: false, latency: 400, downloadThroughput: (400 * 1000) / 8, uploadThroughput: (400 * 1000) / 8 };

test.describe.configure({ mode: "serial" });
test.setTimeout(10 * 60_000);
// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, info) => { test.skip(info.project.name !== "desktop-chromium", "desktop-chromium only"); });
test.beforeAll(() => { mkdirSync(CAPTURE, { recursive: true }); });

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? NaN;

async function throttle(context: BrowserContext, page: Page) {
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", SLOW_3G);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
}

test("classic guest page captures at 390x844 (EN, AR route, Northside demo) are written for the pixel compare", async ({ browser }) => {
  const targets = [
    { name: "guest-en", path: `/b/${SLUG}`, locale: "en-US", staff: false },
    { name: "guest-ar", path: `/b/${SLUG}/ar`, locale: "ar-EG", staff: false },
    { name: "northside-en", path: "/local/preview/demo", locale: "en-US", staff: true },
  ] as const;
  for (const target of targets) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: target.locale, reducedMotion: "reduce", deviceScaleFactor: 1 });
    const page = await context.newPage();
    if (target.staff) await page.route(`${WORKER}/**`, (route) => route.continue({ headers: { ...route.request().headers(), "x-local-test-staff": "test-admin" } }));
    const response = await page.goto(`${WORKER}${target.path}`, { waitUntil: "load" });
    expect(response?.status(), `${target.path} status`).toBe(200);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${CAPTURE}/classic-${target.name}.png`, animations: "disabled" });
    const primary = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--primary").trim().toLowerCase());
    expect(primary, `${target.name}: a classic page keeps site.css's own colour (a template or palette was applied if this differs)`).toBe("#490f24");
    writeFileSync(`${CAPTURE}/classic-${target.name}.html`, await page.content());
    await context.close();
  }
});

test("slow 3G first contentful paint of the classic guest page, median of 5 runs per language, is written for the compare", async ({ browser }) => {
  const samples: Array<{ lang: string; run: number; fcpMs: number | null }> = [];
  for (const lang of ["en", "ar"] as const) {
    for (let run = 1; run <= RUNS; run += 1) {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: lang === "ar" ? "ar-EG" : "en-US", reducedMotion: "reduce", serviceWorkers: "block" });
      const page = await context.newPage();
      await throttle(context, page);
      await page.goto(`${WORKER}/b/${SLUG}${lang === "ar" ? "/ar" : ""}`, { waitUntil: "load", timeout: 120_000 });
      const fcpMs = await page.evaluate(() => {
        const entry = performance.getEntriesByType("paint").find((item) => item.name === "first-contentful-paint");
        return entry ? Math.round(entry.startTime) : null;
      });
      samples.push({ lang, run, fcpMs });
      await context.close();
    }
  }
  const medianOf = (lang: string) => median(samples.filter((sample) => sample.lang === lang && sample.fcpMs !== null).map((sample) => sample.fcpMs as number));
  const summary = { runsPerLanguage: RUNS, en: medianOf("en"), ar: medianOf("ar"), samples };
  writeFileSync(`${CAPTURE}/slow3g-classic-fcp.json`, JSON.stringify(summary, null, 2));
  expect(samples.every((sample) => sample.fcpMs !== null), "every run reports a first contentful paint").toBe(true);
  expect(Number.isFinite(summary.en) && Number.isFinite(summary.ar), `medians (en ${summary.en} ms, ar ${summary.ar} ms)`).toBe(true);
});
