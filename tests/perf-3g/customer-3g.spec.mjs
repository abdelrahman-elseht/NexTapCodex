// Ownership: the 3G/weak-CPU review of the customer page (/local/preview/site through the production-like proxy).
// Review only: it measures and records, it never changes or re-times anything. Profiles (exact values, Chrome DevTools
// Protocol): weak = Slow 3G (2000 ms latency, 400 kbit/s down and up, the classic DevTools Slow 3G preset) + 6x CPU
// slowdown; mid = the same network + 4x CPU; control = no throttling (the runner's own speed, to tell the runner apart
// from the throttle). Tests: cold and repeat loads (LCP, FCP, CLS, TBT, bytes), then one long guest journey
// (journey.mjs), a sweep that taps every control the journey did not touch, and the language switch. Results go to
// PERF_OUT/<profile>/ (rows.json, loads.json, inventory.json, coverage.json, shots/, videos/); report.mjs makes the summary.
import { test } from "@playwright/test";
import { mkdirSync, writeFileSync, renameSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { instrument, loadMetrics, inventory, animationCoverage } from "./harness.mjs";
import { makeActions } from "./actions.mjs";
import { homeJourney, catalogJourney, cartJourney } from "./journey.mjs";

const slow3g = { latency: 2000, downloadThroughput: 50_000, uploadThroughput: 50_000 };
const PROFILES = {
  weak: { label: "Slow 3G (2000 ms, 400 kbit/s) + 6x CPU slowdown", cpu: 6, net: slow3g },
  mid: { label: "Slow 3G (2000 ms, 400 kbit/s) + 4x CPU slowdown", cpu: 4, net: slow3g },
  control: { label: "No throttling (runner speed)", cpu: 1, net: null },
};
const profileName = process.env.PERF_PROFILE || "weak";
const profile = PROFILES[profileName];
const record = process.env.PERF_RECORD === "1";
const loadOnly = process.env.PERF_LOAD_ONLY === "1";
const coldRuns = Number(process.env.PERF_COLD_RUNS || 3);
// PERF_NO_AVIF=1: a browser that cannot show AVIF (CDP Emulation.setDisabledImageTypes, the DevTools "disable AVIF" switch, which
// the browser's own <picture> choice and the page's SitePhoto probe both see). It needs the WebP twins, so the proxy publishes the
// demo photos with twins (PERF_TWINS=1, set by playwright.config.mjs). PERF_TWINS=1 alone is the same page in a browser that shows AVIF.
const noAvif = process.env.PERF_NO_AVIF === "1";
const twins = noAvif || process.env.PERF_TWINS === "1";
const passSuffix = `${noAvif ? "-noavif" : twins ? "-twins" : ""}${record ? "-rec" : ""}`;
const OUT = resolve(process.env.PERF_OUT || "perf-out", `${profileName}${passSuffix}`);
// PERF_H2=1: HTTPS and HTTP/2, as production serves the page (prod-like-proxy.mjs); its certificate is a throwaway one.
const h2 = process.env.PERF_H2 === "1";
if (h2) process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
const ORIGIN = `${h2 ? "https" : "http"}://127.0.0.1:8790`;
const SITE = `${ORIGIN}/local/preview/site`;
mkdirSync(OUT, { recursive: true });
const log = (line) => console.log(`[${profileName}] ${line}`);

function contextOptions() {
  return {
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "en-US", ignoreHTTPSErrors: h2,
    userAgent: "Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
    reducedMotion: "no-preference", acceptDownloads: true, extraHTTPHeaders: { "x-local-test-staff": "test-admin" },
    ...(record ? { recordVideo: { dir: resolve(OUT, "videos"), size: { width: 390, height: 844 } } } : {}),
  };
}

async function openPage(browser) {
  const context = await browser.newContext(contextOptions());
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: ORIGIN }).catch(() => {});
  const page = await context.newPage();
  await page.addInitScript(instrument);
  const cdp = await context.newCDPSession(page);
  const network = { requests: new Map(), finished: [], sent: new Map() };
  await cdp.send("Network.enable");
  // when each request was asked for and at what priority (the request order report)
  cdp.on("Network.requestWillBeSent", (e) => { if (!network.sent.has(e.requestId)) network.sent.set(e.requestId, { at: Date.now(), priority: e.request.initialPriority }); });
  cdp.on("Network.responseReceived", (e) => network.requests.set(e.requestId, { url: e.response.url, type: e.type, status: e.response.status, cache: Boolean(e.response.fromDiskCache || e.response.fromServiceWorker || e.response.fromPrefetchCache), enc: e.response.headers["content-encoding"] || e.response.headers["Content-Encoding"] || "" }));
  cdp.on("Network.loadingFinished", (e) => {
    const r = network.requests.get(e.requestId) || { url: "?", type: "?" };
    let path = r.url; try { path = new URL(r.url).pathname; } catch { /* data: */ }
    const sent = network.sent.get(e.requestId);
    network.finished.push({ path, type: r.type, status: r.status, cache: r.cache, enc: r.enc, encoded: Math.round(e.encodedDataLength), at: Date.now(), sentAt: sent?.at, priority: sent?.priority });
  });
  if (noAvif) await cdp.send("Emulation.setDisabledImageTypes", { imageTypes: ["avif"] });
  if (profile.net) await cdp.send("Network.emulateNetworkConditions", { offline: false, ...profile.net, connectionType: "cellular3g" });
  if (profile.cpu > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: profile.cpu });
  return { context, page, cdp, network, videoStart: Date.now() };
}

async function waitIntroDone(page) {
  await page.waitForFunction(() => {
    const intro = document.documentElement.dataset.intro;
    const pre = document.getElementById("preloader");
    return (!intro || intro === "off") && (!pre || getComputedStyle(pre).visibility === "hidden" || getComputedStyle(pre).display === "none");
  }, undefined, { timeout: 180_000, polling: 250 });
}

function bytesSummary(finished) {
  const byType = {};
  for (const r of finished) {
    const k = r.type || "Other";
    byType[k] = byType[k] || { count: 0, bytes: 0 };
    byType[k].count += 1; byType[k].bytes += r.encoded;
  }
  // Photos by file type: what a browser with and without AVIF asked for (report.mjs prints it per pass).
  const images = {};
  for (const r of finished) {
    const ext = /\.(avif|webp|jpe?g|png|svg|gif)$/i.exec(r.path)?.[1]?.toLowerCase();
    if (!ext || (r.type !== "Image" && ext !== "avif" && ext !== "webp")) continue;
    images[ext] = images[ext] || { count: 0, bytes: 0 };
    images[ext].count += 1; images[ext].bytes += r.encoded;
  }
  return { total: finished.reduce((s, r) => s + r.encoded, 0), count: finished.length, byType, images, largest: finished.slice().sort((a, b) => b.encoded - a.encoded).slice(0, 12).map((r) => ({ path: r.path, type: r.type, bytes: r.encoded, br: r.enc === "br", cache: r.cache })) };
}

// What crossed the wire since the last read (prod-like-proxy.mjs /__perf/wire): the page's and the service worker's
// requests alike, by photo type. A photo the browser took from its own cache never reaches the proxy.
// A photo fetched with sec-fetch-dest "empty" is the service worker saving it (a page's <img> sends "image"): counted
// apart with the time of its first one, since on a real phone those downloads share the line with the page's.
async function wireSince(started) {
  const rows = await (await fetch(new URL("/__perf/wire", SITE))).json();
  const out = { total: 0, count: rows.length, avif: { count: 0, bytes: 0, paths: [] }, webp: { count: 0, bytes: 0 }, swPhotos: { count: 0, bytes: 0, firstAtMs: null, lastAtMs: null } };
  for (const r of rows) {
    out.total += r.bytes;
    if (started && r.dest === "empty" && /\.(avif|webp)$/.test(r.path)) {
      const sw = out.swPhotos, at = r.at - started;
      sw.count += 1; sw.bytes += r.bytes;
      sw.firstAtMs = sw.firstAtMs === null ? at : Math.min(sw.firstAtMs, at);
      sw.lastAtMs = Math.max(sw.lastAtMs ?? at, at);
    }
    const ext = /\.(avif|webp)$/.exec(r.path)?.[1];
    if (ext) { out[ext].count += 1; out[ext].bytes += r.bytes; }
    if (ext === "avif") out.avif.paths.push(r.path);
  }
  return out;
}

async function measureLoad(page, network, label, started) {
  await wireSince();
  await page.goto(SITE, { waitUntil: "load", timeout: 240_000 });
  const loadWall = Date.now() - started;
  await waitIntroDone(page);
  const introDoneWall = Date.now() - started;
  await page.waitForFunction(() => window.__perf && window.__perf.ready.catalogCards, undefined, { timeout: 90_000, polling: 500 }).catch(() => {});
  await page.waitForTimeout(6000);
  const metrics = await page.evaluate(loadMetrics);
  const result = { label, loadWallMs: loadWall, introDoneWallMs: introDoneWall, ...metrics, bytes: bytesSummary(network.finished), wire: await wireSince(started),
    // every photo in the order it finished arriving, with its time from the start of the visit (the photo order report)
    photoTimeline: network.finished.filter((r) => r.type === "Image" || /\.(avif|webp)$/.test(r.path)).map((r) => [r.path.split("/").pop(), r.encoded, r.at - started]),
    // every file but photos: asked for, arrived (ms from the start of the visit), priority
    fileTimeline: network.finished.filter((r) => r.type !== "Image" && !/\.(avif|webp)$/.test(r.path)).map((r) => [r.path.split("/").pop(), r.encoded, (r.sentAt ?? r.at) - started, r.at - started, r.priority]) };
  log(`${label}: LCP ${metrics.lcp} FCP ${metrics.fcp} CLS ${metrics.cls} TBT ${metrics.tbt} bytes ${result.bytes.total} intro-done ${introDoneWall}ms`);
  return result;
}

test.describe.configure({ mode: "serial" });

test("loads: cold first visit and repeat visit", async ({ browser }) => {
  test.skip(record, "the recording run films the journey only");
  const loads = [];
  for (let i = 1; i <= coldRuns; i += 1) {
    const { context, page, network, cdp } = await openPage(browser);
    const cold = await measureLoad(page, network, `cold visit ${i}`, Date.now());
    network.finished.length = 0;
    const repeat = await measureLoad(page, network, `repeat visit ${i}`, Date.now());
    loads.push(cold, repeat);
    // With twins: the service worker saves the menu photos for offline 8 s after its warm-up (sw.js PHOTO_DELAY_MS), so
    // wait and count what it downloaded after the visits too.
    if (twins) { await page.waitForTimeout(20_000); loads.push({ label: `after visit ${i} (service worker saving)`, wire: await wireSince() }); }
    void cdp;
    await context.close();
  }
  // A guest who taps the moment the intro ends on a first visit: Catalog tab, then the first item photo.
  {
    const { context, page, cdp, network } = await openPage(browser);
    const rows = [];
    const a = makeActions({ page, cdp, out: resolve(OUT, "first-tap"), rows, network, videoStart: Date.now(), screenshots: true, log });
    const started = Date.now();
    await page.goto(SITE, { waitUntil: "load", timeout: 240_000 });
    await waitIntroDone(page);
    const introDone = Date.now() - started;
    await a.tap("First tap the moment the intro ends: Catalog tab", "Load", page.locator('.tabbar .tab[data-index="1"]'), { maxMs: 30_000 });
    await a.tap("Second tap: first item photo (item window)", "Load", page.locator("#page-catalog .product-photo").first(), { maxMs: 30_000 });
    loads.push({ label: "cold visit, tapping at once", introDoneWallMs: introDone, firstTaps: rows });
    await context.close();
  }
  writeFileSync(resolve(OUT, "loads.json"), JSON.stringify({ profile: profileName, pass: passSuffix || "plain", label: profile.label + (noAvif ? ", AVIF disabled (WebP twins)" : twins ? ", WebP twins published" : ""), loads }, null, 1));
});

test("journey: every tap, swipe and animation, then the sweep", async ({ browser }) => {
  test.skip(loadOnly, "load-only run");
  const { context, page, cdp, network, videoStart } = await openPage(browser);
  const rows = [];
  const a = makeActions({ page, cdp, out: OUT, rows, network, videoStart, screenshots: !record, log });
  await page.goto(SITE, { waitUntil: "load", timeout: 240_000 });
  await waitIntroDone(page);
  await page.waitForTimeout(3000);
  const parts = [["home", homeJourney], ["catalog", catalogJourney], ["cart", cartJourney]];
  for (const [name, part] of parts) {
    try { await part(page, a); } catch (error) { a.missing(`(${name} journey stopped)`, name, String(error.message || error).split("\n")[0].slice(0, 200)); }
    await a.closeAll();
  }

  // Sweep: every visible control on each tab that no finger touched yet gets one measured tap.
  let nextId = 1;
  for (const [tab, pageId] of [[0, "page-home"], [1, "page-catalog"], [2, "page-cart"]]) {
    await a.closeAll();
    await a.goTab(tab);
    const list = await page.evaluate(inventory, nextId);
    nextId += list.length + 1;
    const todo = list.filter((c) => (c.page === pageId) && !c.touched && !c.hidden && !c.disabled && !c.inDialog && !/^(\/|https?:)/.test(c.href) && c.type !== "hidden").slice(0, 70);
    log(`sweep ${pageId}: ${todo.length} untouched controls`);
    for (const c of todo) {
      await a.tap(`Sweep: ${c.el} "${c.label}"`, `Sweep ${pageId.replace("page-", "")}`, page.locator(`[data-perf-id="${c.perfId}"]`), { maxMs: 8000 });
      await a.closeAll();
      await a.goTab(tab);
    }
  }
  writeFileSync(resolve(OUT, "inventory.json"), JSON.stringify(await page.evaluate(inventory, nextId), null, 1));
  writeFileSync(resolve(OUT, "coverage.json"), JSON.stringify(await page.evaluate(animationCoverage), null, 1));

  // Language switch: a full page load of the other language, measured from the tap.
  await a.goTab(0);
  await page.evaluate(() => { window.__perfAllowNav = true; scrollTo(0, 0); });
  const lang = page.locator("#lang");
  if (await lang.count()) {
    const box = await lang.boundingBox().catch(() => null);
    if (box) {
      const started = Date.now();
      network.finished.length = 0;
      const row = { n: rows.length + 1, name: "Language link: switch page language (full page load)", area: "Home", kind: "navigation", videoAtSec: +((started - videoStart) / 1000).toFixed(1) };
      try {
        await Promise.all([page.waitForEvent("load", { timeout: 240_000 }), page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)]);
        row.loadWallMs = Date.now() - started;
        await waitIntroDone(page);
        row.introDoneWallMs = Date.now() - started;
        Object.assign(row, await page.evaluate(loadMetrics));
        row.bytes = network.finished.reduce((s, r) => s + r.encoded, 0);
      } catch (error) { row.error = String(error.message || error).split("\n")[0]; }
      rows.push(row);
      a.save();
    }
  }
  writeFileSync(resolve(OUT, "network.json"), JSON.stringify(bytesSummary(network.finished), null, 1));
  const video = page.video();
  await context.close();
  if (video) {
    const path = await video.path().catch(() => null);
    if (path && existsSync(path)) renameSync(path, resolve(OUT, "videos", "journey.webm"));
  }
  writeFileSync(resolve(OUT, "meta.json"), JSON.stringify({ profile: profileName, label: profile.label, record, rows: rows.length, finishedAt: new Date().toISOString() }, null, 1));
});
