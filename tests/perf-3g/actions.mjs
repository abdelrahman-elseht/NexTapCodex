// Ownership: Node-side measured actions for the 3G/weak-CPU review (tests/perf-3g). `makeActions` wraps a page in step
// helpers (tap, swipe, scroll, type, watch) that each measure one interaction with harness.mjs (begin/settle), record the
// bytes the network carried during it, take a screenshot when asked, and append one row. A missing control becomes a
// "not found" row instead of failing the run, so one broken step never hides the rest of the review.
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { begin, settle } from "./harness.mjs";

export const slug = (text) => String(text).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50);

export function feel(m, kind) {
  const response = m.eventMs === null && m.visualMs === null ? null : Math.max(m.eventMs || 0, m.visualMs || 0);
  let felt;
  if (kind === "watch" || kind === "scroll" || kind === "swipe") felt = null;
  else if (response === null) felt = "no visible change";
  else if (response <= 100) felt = "instant";
  else if (response <= 300) felt = "slight delay";
  else if (response <= 1000) felt = "noticeable delay";
  else felt = "feels stuck";
  const moving = m.expectedFrames >= 6;
  const smooth = !moving ? "n/a" : m.dropped / m.expectedFrames > 0.25 || m.worstFrameGapMs > 100 ? "stutters" : m.dropped / m.expectedFrames > 0.1 || m.worstFrameGapMs > 50 ? "some dropped frames" : "smooth";
  return { responseMs: response, felt, smooth };
}

export function makeActions({ page, cdp, out, rows, network, videoStart, screenshots, log }) {
  mkdirSync(resolve(out, "shots"), { recursive: true });
  const save = () => writeFileSync(resolve(out, "rows.json"), JSON.stringify(rows, null, 1));

  async function step(name, area, action, opt = {}) {
    const kind = opt.kind || "tap";
    const row = { n: rows.length + 1, name, area, kind, videoAtSec: +((Date.now() - videoStart) / 1000).toFixed(1) };
    const netStart = network.finished.length;
    try {
      await page.evaluate(begin);
      await action();
      const m = await page.evaluate(settle, { quietMs: opt.quietMs ?? 500, maxMs: opt.maxMs ?? 8000, minMs: opt.minMs ?? 300 });
      Object.assign(row, m, feel(m, kind));
    } catch (error) {
      row.error = String(error && error.message ? error.message : error).split("\n")[0].slice(0, 220);
    }
    const during = network.finished.slice(netStart);
    row.requests = during.length;
    row.bytes = during.reduce((s, r) => s + r.encoded, 0);
    row.requestPaths = during.slice(0, 6).map((r) => r.path);
    if (screenshots) {
      const shot = `shots/${String(row.n).padStart(3, "0")}-${slug(name)}.png`;
      try { await page.screenshot({ path: resolve(out, shot), timeout: 45_000 }); row.shot = shot; } catch { /* page busy */ }
    }
    rows.push(row);
    save();
    log(`${row.n} ${name}: ${row.error ? `ERROR ${row.error}` : `${row.felt ?? row.smooth} resp ${row.responseMs}ms settle ${row.settleMs}ms dropped ${row.dropped}/${row.expectedFrames} LT ${row.longTaskMs}ms`}`);
    return row;
  }

  function missing(name, area, why) {
    const row = { n: rows.length + 1, name, area, kind: "tap", notFound: why };
    rows.push(row);
    save();
    log(`${row.n} ${name}: not found (${why})`);
    return row;
  }

  // Brings a control on screen before the measured window starts (the scroll is not part of the tap).
  async function prep(locator) {
    const target = locator.first();
    if (!(await target.count())) return null;
    try { await target.scrollIntoViewIfNeeded({ timeout: 8000 }); } catch { /* inert or off-page */ }
    await page.waitForTimeout(500);
    const box = await target.boundingBox().catch(() => null);
    if (!box || box.width === 0) return null;
    const vp = page.viewportSize();
    const x = Math.min(Math.max(box.x + box.width / 2, 2), vp.width - 2);
    const y = Math.min(Math.max(box.y + box.height / 2, 2), vp.height - 2);
    return { x, y, box };
  }

  async function tap(name, area, locator, opt = {}) {
    const at = await prep(locator);
    if (!at) return missing(name, area, "control not visible");
    return step(name, area, () => page.touchscreen.tap(at.x, at.y), opt);
  }

  async function tapAt(name, area, x, y, opt = {}) {
    return step(name, area, () => page.touchscreen.tap(x, y), opt);
  }

  async function drag(x, y, dx, dy, ms = 260) {
    const steps = 10;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let i = 1; i <= steps; i += 1) {
      await new Promise((r) => setTimeout(r, ms / steps));
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + (dx * i) / steps, y: y + (dy * i) / steps }] });
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  }

  async function swipe(name, area, locator, dx, dy = 0, opt = {}) {
    const at = await prep(locator);
    if (!at) return missing(name, area, "row not visible");
    const startX = dx < 0 ? Math.min(at.box.x + at.box.width * 0.8, 370) : Math.max(at.box.x + at.box.width * 0.2, 20);
    return step(name, area, () => drag(startX, at.y, dx, dy, opt.dragMs), { kind: "swipe", maxMs: 6000, ...opt });
  }

  async function scroll(name, area, dy, opt = {}) {
    return step(name, area, async () => {
      await cdp.send("Input.synthesizeScrollGesture", { x: 195, y: dy > 0 ? 600 : 250, yDistance: -dy, speed: 1600, gestureSourceType: "touch", preventFling: false });
    }, { kind: "scroll", maxMs: 12_000, ...opt });
  }

  async function type(name, area, locator, text, opt = {}) {
    const at = await prep(locator);
    if (!at) return missing(name, area, "field not visible");
    await page.touchscreen.tap(at.x, at.y);
    await page.waitForTimeout(800);
    return step(name, area, () => page.keyboard.type(text, { delay: 140 }), { kind: "typing", ...opt });
  }

  async function watch(name, area, ms) {
    return step(name, area, () => Promise.resolve(), { kind: "watch", minMs: ms, quietMs: 0, maxMs: ms + 200 });
  }

  // Unmeasured: the receipt's film plays over the finished receipt and a tap during it only ends it, so a button is pressed once
  // the film's own layers are gone.
  async function filmOver() {
    await page.waitForFunction(() => !document.querySelector(".cf-overlay :is(.cf-shell, .cf-gap, .cf-face, .cf-deck, .cf-air)"), null, { timeout: 15_000 }).catch(() => {});
  }

  // Unmeasured clean-up: close any open window or receipt so the next step starts from a known state.
  async function closeAll() {
    for (let i = 0; i < 3; i += 1) {
      const open = await page.evaluate(() => [...document.querySelectorAll("dialog[open]")].map((d) => d.id)).catch(() => []);
      const receipt = await page.locator(".cf-overlay").isVisible().catch(() => false);
      if (!open.length && !receipt) return;
      if (receipt) {
        await filmOver();
        // a sent order's receipt has no Cancel: its Done button closes it
        const cancel = page.locator("[data-cf-cancel]");
        await ((await cancel.count()) ? cancel : page.locator(".cf-actions button:not([data-cf-code])")).first().tap({ timeout: 5000, force: true }).catch(() => {});
      }
      else await page.keyboard.press("Escape").catch(() => {});
      await page.waitForTimeout(1500);
    }
  }

  async function goTab(index) {
    const current = await page.evaluate(() => (document.querySelector('.tabbar .tab[aria-current="page"]') || {}).dataset?.index ?? null).catch(() => null);
    if (String(current) === String(index)) return;
    await page.locator(`.tabbar .tab[data-index="${index}"]`).tap({ timeout: 10_000, force: true }).catch(() => {});
    await page.waitForTimeout(2500);
  }

  return { step, missing, prep, tap, tapAt, swipe, scroll, type, watch, drag, filmOver, closeAll, goTab, save };
}
