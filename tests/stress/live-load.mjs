// Live load test of the hosted demo (owner OK, 2026-12-13): real guest journeys replayed with fetch, no installs.
// Run only by .github/workflows/live-load.yml. Limits: at most 150k requests and 125 test orders; every test order carries the
// note "load test" and a phone 01099xxxxxx so the rows can be found and removed afterwards.
// LOAD_MODE=smoke sends 2 orders and a short browse; full runs the browse ramp, the order journeys and the limit probe.
import { writeFile } from "node:fs/promises";

const STAFF = process.env.STAFF_ORIGIN;
const OWNER = process.env.OWNER_ORIGIN;
const MODE = process.env.LOAD_MODE ?? "smoke";
const SLUG = "synthetic-profile", BIZ = "biz-test-001", PAGE = "page-test-001";
const REQUEST_CAP = 150_000, ORDER_CAP = 125;
const ownerPage = `${OWNER}/owner/businesses/${BIZ}/pages/${PAGE}`;
const ownerHeaders = { "content-type": "application/json", "x-owner-grant-revision": "1", "x-owner-service-revision": "1",
  "x-owner-assignment-revision": "1", "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0" };
const items = [{ name: "House cappuccino", quantity: 1 }, { name: "Butter croissant", quantity: 1 }];

let sent = 0, orders = 0;
const out = { mode: MODE, startedAt: new Date().toISOString(), browse: [], orderJourneys: [], limitProbe: null, orderIds: [], phones: [], requests: 0 };

async function req(url, init = {}) {
  if (++sent > REQUEST_CAP) return { status: -1, ms: 0, err: "cap" };
  const t = performance.now();
  try {
    const r = await fetch(url, { ...init, redirect: "manual" });
    const body = await r.text();
    return { status: r.status, ms: performance.now() - t, body };
  } catch (e) { return { status: 0, ms: performance.now() - t, err: String(e.cause?.code ?? e.message) }; }
}
const post = (url, body, headers = { "content-type": "application/json" }) => req(url, { method: "POST", headers, body: JSON.stringify(body) });
const ok = (s) => s >= 200 && s < 400;
const pct = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))]); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The customer page: one HTML document with the menu inside it, then its same-origin CSS, JS and pictures.
let assets = [];
async function findAssets() {
  const r = await req(`${STAFF}/local/preview/site`);
  const found = new Set();
  for (const m of (r.body ?? "").matchAll(/(?:src|href)="(\/[^"#?]+\.(?:css|js|woff2|png|jpe?g|webp|avif|svg))(?:\?[^"]*)?"/g)) found.add(m[1]);
  assets = [...found];
  return { status: r.status, htmlKb: Math.round((r.body?.length ?? 0) / 1024), assets: assets.length };
}

// A guest opens the menu: HTML, then (first visit) the assets six at a time like a browser. A returning guest's service
// worker has the assets, so only the HTML goes out. "Menu shown" is the HTML plus every CSS and JS file.
async function browseJourney() {
  const first = Math.random() < 0.7;
  const t = performance.now();
  const html = await req(`${STAFF}/local/preview/site`);
  const statuses = [html.status];
  if (first && ok(html.status)) {
    const queue = [...assets];
    await Promise.all(Array.from({ length: 6 }, async () => { for (let a; (a = queue.shift());) statuses.push((await req(`${STAFF}${a}`)).status); }));
  }
  return { ok: statuses.every(ok), menuMs: performance.now() - t, htmlMs: html.ms, statuses, err: html.err };
}

async function browseStep(concurrency, seconds) {
  const end = Date.now() + seconds * 1000, menu = [], html = [], bad = {};
  let journeys = 0, good = 0;
  const before = sent;
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (Date.now() < end && sent < REQUEST_CAP) {
      const j = await browseJourney(); journeys++;
      if (j.ok) { good++; menu.push(j.menuMs); html.push(j.htmlMs); }
      else for (const s of j.statuses.filter((s) => !ok(s))) bad[j.err ?? s] = (bad[j.err ?? s] ?? 0) + 1;
    }
  }));
  return { concurrency, seconds, journeys, successRate: +(good / Math.max(1, journeys)).toFixed(4), requestsPerSecond: Math.round((sent - before) / seconds),
    menuMs: { p50: pct(menu, 0.5), p95: pct(menu, 0.95), p99: pct(menu, 0.99) }, htmlMs: { p50: pct(html, 0.5), p95: pct(html, 0.95) }, errors: bad };
}

// One full order: a guest sends it, a waiter scans its code (the same order again), staff accept it on their phone, the
// cashier stamps the guest's card, and the guest's page checks it and sees "Confirmed".
async function orderJourney(i) {
  if (++orders > ORDER_CAP) return { skipped: "order cap" };
  const id = crypto.randomUUID(), phone = `01099${String(100000 + i).slice(-6)}`, cookie = crypto.randomUUID();
  out.orderIds.push(id); out.phones.push(phone);
  const guest = { "content-type": "application/json", cookie: `nx_pager=${cookie}` };
  const j = { i };
  const submit = await post(`${STAFF}/api/pager/${SLUG}`, { idempotencyKey: id, mode: "dine_in", tableNumber: String(1 + (i % 40)), phone, customerName: "Load test",
    note: "load test", items }, guest);
  j.submit = { status: submit.status, ms: Math.round(submit.ms), body: submit.status === 202 ? undefined : submit.body?.slice(0, 160) };
  if (submit.status !== 202) return j;
  if (i % 4 === 0) { const scan = await post(`${STAFF}/api/pager/${SLUG}`, { idempotencyKey: id, mode: "dine_in", tableNumber: String(1 + (i % 40)), customerName: "Waiter scan", items }, guest);
    j.waiterScan = { status: scan.status, ms: Math.round(scan.ms), already: /"already":true/.test(scan.body ?? "") }; }
  await sleep(2000); // the staff member picks up the phone
  const accept = await post(`${ownerPage}/pager/orders/${id}`, { action: "done" }, ownerHeaders);
  j.accept = { status: accept.status, ms: Math.round(accept.ms), body: ok(accept.status) ? undefined : accept.body?.slice(0, 160) };
  const stamp = await post(`${ownerPage}/loyalty/orders/${id}/stamp`, { idempotencyKey: `load-${crypto.randomUUID()}` }, ownerHeaders);
  j.stamp = { status: stamp.status, ms: Math.round(stamp.ms), body: ok(stamp.status) ? undefined : stamp.body?.slice(0, 160) };
  const status = await post(`${STAFF}/api/pager/${SLUG}/status`, { orderId: id }, guest);
  j.status = { status: status.status, ms: Math.round(status.ms), state: /"state":"(\w+)"/.exec(status.body ?? "")?.[1] ?? null };
  j.confirmed = j.status.state === "confirmed";
  j.systemMsToConfirmed = Math.round(submit.ms + accept.ms + status.ms);
  return j;
}

function orderSummary(list) {
  const done = list.filter((j) => j.submit);
  const tally = (key) => done.reduce((m, j) => { const s = j[key]?.status; if (s !== undefined) m[s] = (m[s] ?? 0) + 1; return m; }, {});
  const ms = (key) => done.map((j) => j[key]?.ms).filter((x) => typeof x === "number");
  return { orders: done.length, confirmed: done.filter((j) => j.confirmed).length,
    successRate: +(done.filter((j) => j.confirmed && ok(j.stamp?.status ?? 0)).length / Math.max(1, done.length)).toFixed(3),
    submit: { statuses: tally("submit"), p50: pct(ms("submit"), 0.5), p95: pct(ms("submit"), 0.95) },
    accept: { statuses: tally("accept"), p50: pct(ms("accept"), 0.5), p95: pct(ms("accept"), 0.95) },
    stamp: { statuses: tally("stamp"), p50: pct(ms("stamp"), 0.5), p95: pct(ms("stamp"), 0.95) },
    status: { statuses: tally("status"), p50: pct(ms("status"), 0.5) },
    waiterScanAlready: done.filter((j) => j.waiterScan?.already).length + "/" + done.filter((j) => j.waiterScan).length,
    systemMsToConfirmed: { p50: pct(done.map((j) => j.systemMsToConfirmed).filter(Boolean), 0.5), p95: pct(done.map((j) => j.systemMsToConfirmed).filter(Boolean), 0.95) },
    firstErrors: done.flatMap((j) => ["submit", "accept", "stamp"].map((k) => j[k]?.body).filter(Boolean)).slice(0, 5) };
}

async function main() {
  out.page = await findAssets();
  console.log("page", out.page);
  if (MODE === "orders") {
    // The order journeys alone, after a full run whose browse ramp used the request budget.
    const list = [];
    await Promise.all(Array.from({ length: 40 }, async (_, i) => { await sleep(i * 5000); list.push(await orderJourney(100 + i)); }));
    out.orderJourneys = list; out.orderSummary = orderSummary(list);
    await sleep(61_000);
    const burst = await Promise.all(Array.from({ length: 20 }, (_, k) => orderJourney(300 + k)));
    const checks = await Promise.all(Array.from({ length: 20 }, () => post(`${STAFF}/api/pager/${SLUG}/status`, { orderId: out.orderIds[0] })));
    out.limitProbe = { ordersAtOnce: burst.reduce((m, j) => { const s = j.submit?.status ?? "none"; m[s] = (m[s] ?? 0) + 1; return m; }, {}),
      statusChecksAtOnce: checks.reduce((m, r) => { m[r.status] = (m[r.status] ?? 0) + 1; return m; }, {}) };
  } else if (MODE === "smoke") {
    out.browse.push(await browseStep(5, 10));
    const list = []; for (let i = 0; i < 2; i++) list.push(await orderJourney(i));
    out.orderJourneys = list; out.orderSummary = orderSummary(list);
  } else {
    // Ramp until a step breaks (under 90% of journeys work) or the request cap is near.
    for (const c of [10, 25, 50, 100, 200, 400, 800]) {
      const step = await browseStep(c, 20); out.browse.push(step); console.log("browse", JSON.stringify(step));
      if (step.successRate < 0.9 || sent > REQUEST_CAP * 0.7) break;
    }
    // 40 order journeys at 12 a minute (the per-address limit is 15 a minute), while 50 guests keep browsing.
    const background = browseStep(50, 200);
    const list = [];
    await Promise.all(Array.from({ length: 40 }, async (_, i) => { await sleep(i * 5000); list.push(await orderJourney(100 + i)); }));
    out.busyBrowse = await background; out.orderJourneys = list; out.orderSummary = orderSummary(list);
    console.log("orders", JSON.stringify(out.orderSummary));
    // The limits under a burst from one address (one café's Wi-Fi): 20 orders at once, 20 status checks at once.
    await sleep(61_000);
    const burst = await Promise.all(Array.from({ length: 20 }, (_, k) => orderJourney(300 + k)));
    const checks = await Promise.all(Array.from({ length: 20 }, () => post(`${STAFF}/api/pager/${SLUG}/status`, { orderId: out.orderIds[0] })));
    out.limitProbe = { ordersAtOnce: burst.reduce((m, j) => { const s = j.submit?.status ?? "none"; m[s] = (m[s] ?? 0) + 1; return m; }, {}),
      statusChecksAtOnce: checks.reduce((m, r) => { m[r.status] = (m[r.status] ?? 0) + 1; return m; }, {}) };
    console.log("limits", JSON.stringify(out.limitProbe));
  }
  out.requests = sent; out.testOrders = orders; out.endedAt = new Date().toISOString();
  await writeFile("live-load-results.json", JSON.stringify(out, null, 2));
  // The run's artifact may be out of reach for whoever reads the run, so the whole result also goes to the log.
  console.log("RESULTS " + JSON.stringify(out));
  console.log("summary", JSON.stringify({ requests: sent, orders, browse: out.browse.map((s) => [s.concurrency, s.successRate, s.requestsPerSecond, s.menuMs.p95]), order: out.orderSummary }));
}
main().catch(async (e) => { out.error = String(e); await writeFile("live-load-results.json", JSON.stringify(out, null, 2)); process.exit(1); });
