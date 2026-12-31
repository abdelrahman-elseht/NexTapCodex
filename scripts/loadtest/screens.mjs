// The real cashier pages: opens the built owner app in Chromium for a few of the biggest cafes, signed in as the seeded
// cashier, and works them as a cashier does, by clicking (confirm, ready, close a cancelled one). Each page's pushes are
// handed to its service worker as a phone would get them. For every order of those cafes it keeps what the screen showed
// and judges it: seen exactly once, right items and total, never back after Confirm, plus the Late badge and how quickly
// the page answers with many orders open. The page's connection also feeds the driver's own "reached the cashier" record.
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { lookAtPage, watchPage } from "./screens-page.mjs";
import { percentiles } from "./record.mjs";
import { log } from "./cloudflare.mjs";
import { reportDir } from "./config.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const between = ([low, high]) => low + Math.random() * (high - low);
const DEVICES = { desktop: { viewport: { width: 1366, height: 768 }, hasTouch: false, isMobile: false }, phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } };

export async function openScreens(state, run, cafes) {
  const s = run.s;
  // a machine with its own Chromium at another revision than the repo's Playwright expects
  const own = process.env.LT_CHROMIUM ?? (!existsSync(chromium.executablePath()) && existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined);
  const browser = await chromium.launch({ channel: "chromium", ...(own ? { executablePath: own } : {}) });
  const screens = new Screens(browser, state, run);
  try { for (const [n, cafe] of cafes.entries()) await screens.open(cafe, n); } catch (error) { await browser.close(); throw error; }
  log(`real cashier pages open: ${cafes.length} (late after ${s.pageLateMin} min)`);
  return screens;
}

class Screens {
  constructor(browser, state, run) {
    this.browser = browser;
    this.origin = state.ownerOrigin;
    this.run = run;
    this.pages = new Map();
    this.orders = new Map();   // order id -> what its page showed
    this.byName = new Map();
    this.long = [];
    this.tabs = [];
    this.lates = [];
    this.stray = [];
    this.taken = 0;
    this.dropped = [];
    this.hidden = [];
    this.pressedAgain = 0;
  }

  has(cafe) { return this.pages.has(cafe.i); }
  device(cafe) { return this.pages.get(cafe.i)?.device ?? "simulated"; }
  /** When this order's card was first in New on its page. */
  cardAt(id) { return this.orders.get(id)?.firstNew; }
  /** When the page first showed this order at all: the red screen, a card in New, or New's count rising for it. */
  signAt(id) { const o = this.orders.get(id); return o && firstSign(o); }
  /** Stands where the simulated cashier would in the driver: the page does its own tapping. */
  shim(cafe) { return this.pages.get(cafe.i).shim; }

  async open(cafe, n) {
    const device = n < this.run.s.pageDesktop ? "desktop" : "phone";
    const context = await this.browser.newContext({ ...DEVICES[device], locale: "en-US" });
    await context.grantPermissions(["notifications"], { origin: this.origin });
    await context.addInitScript(watchPage);
    const cookie = (name, value) => ({ name, value, domain: new URL(this.origin).hostname, path: "/", secure: true, httpOnly: true, sameSite: "Lax" });
    await context.addCookies([cookie("__Host-nextap_owner_session", cafe.session), cookie("nextap_counter", cafe.counter)]);
    // the seeded push subscription is the one the Worker sends to: the page must not replace it
    await context.route("**/counter/pager-device", (route) => route.fulfill({ json: {} }));
    const page = await context.newPage();
    const one = { n, device, cafe, context, page, held: [], offline: false, paused: false, busy: false, conns: 0, max: 0, shotAt: 0, chain: Promise.resolve(),
      tabs: [], shim: { manual: true, closed4001: [], conn: null, open() {}, stop() {} } };
    this.pages.set(cafe.i, one);
    page.on("pageerror", (error) => this.stray.push({ page: n, error: String(error.message).slice(0, 200) }));
    page.on("websocket", (socket) => this.socket(one, socket));
    page.on("response", (response) => void this.response(one, response));
    const cdp = await context.newCDPSession(page);
    cdp.on("ServiceWorker.workerRegistrationUpdated", ({ registrations }) => {
      for (const r of registrations) if (!r.isDeleted && r.scopeURL.startsWith(`${this.origin}/owner`)) one.registrationId = r.registrationId;
    });
    await cdp.send("ServiceWorker.enable");
    one.cdp = cdp;
    context.on("serviceworker", (worker) => { one.worker = worker; });
    await page.goto(`${this.origin}/owner/`);
    // signed in already by the seed's counter lock; one tap turns the ring on, as a cashier does first
    const gate = page.getByTestId("counter-tap-gate");
    await gate.click({ timeout: 60_000 }).catch(async (error) => {
      throw new Error(`loadtest: no cashier screen; the page shows: ${(await page.locator("body").innerText().catch(() => "")).slice(0, 400)} (${error.message.split("\n")[0]})`);
    });
    await page.locator("#orders-tab-new").waitFor({ timeout: 30_000 });
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    for (let i = 0; i < 150 && !(one.registrationId && one.shim.conn); i++) await sleep(200);
    if (!one.registrationId || !one.shim.conn) throw new Error(`loadtest: page ${n} has no ${one.registrationId ? "live connection" : "service worker"}`);
    one.loop = this.work(one);
  }

  // ---- what reaches the page ----
  socket(one, socket) {
    if (!socket.url().includes("/counter/live")) return;
    const conn = { n: ++one.conns, openedAt: Date.now(), ids: new Set() }, calls = new Map();
    socket.on("framereceived", ({ payload }) => {
      let message;
      try { message = JSON.parse(payload); } catch { return; }
      if (message.type === "hello") one.shim.conn = conn;
      else if ((message.type === "ring" || message.type === "order") && this.orders.get(message.id)?.drop !== true) this.run.onOrder(one.cafe, message, conn);
      else if (message.type === "answered") this.run.onAnswered(one.cafe, message);
      else if (message.type === "answer" && ![401, 403, 423].includes(message.status) && message.status < 500) {
        const call = calls.get(message.n);
        if (call) this.answered(call.id, call.action, message.status, parse(message.body));
      }
    });
    socket.on("framesent", ({ payload }) => {
      if (!String(payload).startsWith("call ")) return;
      const call = parse(String(payload).slice(5));
      const id = /\/orders\/([0-9a-f-]{36})$/.exec(call?.path ?? "")?.[1], body = parse(call?.body);
      if (!id || !body) return;
      calls.set(call.n, { id, action: body.action });
      this.sent(id, body);
    });
    socket.on("close", () => { if (one.shim.conn === conn) one.shim.conn = null; });
  }
  async response(one, response) {
    const request = response.request(), id = /\/counter\/orders\/([0-9a-f-]{36})$/.exec(request.url())?.[1];
    if (!id || request.method() !== "POST") return;
    const body = parse(request.postData());
    if (!body) return;
    this.sent(id, body);
    this.answered(id, body.action, response.status(), parse(await response.text().catch(() => "")));
  }
  sent(id, body) {
    const order = this.orders.get(id);
    if (!order) return;
    if (body.action === "done") { order.record.tConfirm ??= Date.now(); order.record.stampAsked = Boolean(body.stamp); }
    if (body.action === "ready") order.record.tReady ??= Date.now();
  }
  answered(id, action, status, body) {
    const order = this.orders.get(id);
    if (!order) return;
    if (action === "done" && order.record.confirmOk === undefined) this.run.settleConfirm(order.record, status, body);
    if (action === "ready" && order.readyStatus === undefined) { order.readyStatus = status; this.run.settleReady(order.record, status); }
  }

  /** Before the order is sent, so that nothing can arrive unannounced. */
  async sending(record) {
    const one = this.pages.get(record.cafe.i);
    const order = { id: record.id, record, page: one.n, name: record.order.expected.name, new: 0, dups: [], back: 0, wrong: new Set() };
    this.orders.set(record.id, order);
    this.byName.set(order.name, order);
    if (this.run.s.pageDropNth && !record.wantsCancel && ++this.taken === this.run.s.pageDropNth) {
      order.drop = true;
      record.wantsCancel = false;
      this.dropped.push(record.id);
      await one.page.evaluate((id) => window.__lt.drop.add(id), record.id);
    }
  }

  /** A decrypted push for one of these cafes, handed to the page's service worker as the phone's push service would. */
  push(cafeIndex, payload) {
    const one = this.pages.get(cafeIndex);
    if (!one || this.orders.get(payload.o)?.drop || one.noPush) return;
    const data = JSON.stringify(payload);
    if (one.offline) { one.held.push({ id: payload.o, data }); return; }
    this.deliver(one, payload.o, data);
  }
  deliver(one, id, data) {
    const order = this.orders.get(id);
    one.chain = one.chain.then(() => one.cdp.send("ServiceWorker.deliverPushMessage", { origin: this.origin, registrationId: one.registrationId, data }))
      .then(() => { if (order) order.pushDelivered ??= Date.now(); })
      .catch((error) => this.stray.push({ page: one.n, error: `push not delivered: ${error.message.slice(0, 150)}` }));
  }

  // ---- what the page showed ----
  event(one, e) {
    if (e.e === "long") { this.long.push({ ...e, page: one.n }); return; }
    if (e.e === "tab") { this.tabs.push({ ...e, page: one.n }); return; }
    if (e.e === "sound") { one.sounding = e.on; if (e.on) one.soundAt = e.t; return; }
    if (e.e === "ringScreen") { one.ringUp = e.on; return; }
    if (e.e === "selected") { one.tabs.push(e); return; }
    if (e.e === "count") {
      // a count names no order: each rise goes to the oldest one that reached this page and has none yet
      const waiting = [...this.orders.values()].filter((o) => o.page === one.n && !o.drop && !o.counted && o.record.screen[0]?.t <= e.t && !(o.record.tConfirm < e.t))
        .sort((a, b) => a.record.screen[0].t - b.record.screen[0].t);
      for (const o of waiting.slice(0, e.by)) o.counted = e.t;
      return;
    }
    const order = e.key ? this.orders.get(e.key) : this.byName.get(e.name);
    if (!order) { if (e.e === "in" || e.e === "ring") this.stray.push({ page: one.n, error: `a card for no known order: ${e.key ?? e.name}` }); return; }
    const expected = order.record.order.expected;
    if (e.e === "in" && e.tab === "new") {
      order.new++;
      order.firstNew ??= e.t;
      order.soundAtCard ??= Boolean(one.sounding);
      if (order.leftAfterTap) order.back++;
      if (e.title && !e.title.includes(expected.name)) order.wrong.add("name");
      if (e.summary !== undefined && e.summary !== expected.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")) order.wrong.add("items_in_row");
    } else if (e.e === "in") order.making ??= e.t;
    else if (e.e === "out" && e.tab === "new" && order.tapped) order.leftAfterTap ??= e.t;
    else if (e.e === "ring") { order.ring ??= e.t; if (order.leftAfterTap && e.t - order.leftAfterTap > 1000) order.back++; }
    else if (e.e === "tap" && e.action === "confirm") {
      order.tapped ??= e.t;
      const lines = (list) => JSON.stringify(list.map((i) => [i.line.replace(/\s+/g, " "), i.o]));
      if (e.title !== undefined && !e.title.includes(expected.name)) order.wrong.add("name");
      if (lines(e.items) !== lines(expected.items.map((i) => ({ line: `${i.quantity}× ${i.name}`, o: i.options ?? [] })))) order.wrong.add("items");
      if (e.total !== expected.total) order.wrong.add(`total`);
    } else if (e.e === "tap") order.readyTap ??= e.t;
    else if (e.e === "left") { order[e.action === "confirm" ? "confirmShown" : "readyShown"] ??= e; }
    else if (e.e === "dup") order.dups.push(e.where);
    else if (e.e === "cancelled") order.cancelShown ??= e.t;
    else if (e.e === "note") { if (e.cancel) order.cancelNote ??= e.t; else order.note ??= e.t; }
    else if (e.e === "late") { order[e.ring ? "lateRing" : "lateNew"] ??= e.t; }
  }

  async look(one) {
    const look = await one.page.evaluate(lookAtPage);
    for (const e of look.events) this.event(one, e);
    const open = look.counts.new + look.counts.making;
    if (open > one.max && Date.now() - one.shotAt > 2000) {
      one.max = open;
      one.shotAt = Date.now();
      await mkdir(reportDir, { recursive: true });
      await one.page.screenshot({ path: join(reportDir, `cashier-page-${one.n + 1}.png`) });
    }
    return look;
  }

  /** Was New the open tab when this order reached the page, and until its card (or for 2 s)? Only then is a late or
   * missing card the page's doing: the cashier on another tab sees New's cards when coming back. */
  newWasOpen(o) {
    const arrived = o.record.screen[0]?.t, tabs = this.pageOf(o).tabs;
    if (arrived === undefined || tabs.findLast((e) => e.t <= arrived)?.tab !== "new") return false;
    const until = o.firstNew ?? arrived + 2000;
    return !tabs.some((e) => e.t > arrived && e.t < until && e.tab !== "new");
  }
  pageOf(o) { return [...this.pages.values()].find((one) => one.n === o.page); }

  // ---- the cashier ----
  due(order, now, delay, from) {
    order[delay] ??= between(delay === "confirmDelay" ? this.run.s.confirmMs : this.run.s.readyMs) + (delay === "confirmDelay" && order.record.wantsCancel ? 8000 : 0);
    return from !== undefined && now - from >= order[delay];
  }
  /** One press at a time, as one person does. */
  async act(one) {
    const look = await this.look(one);
    if (one.paused) return false;
    const page = one.page, now = Date.now(), press = (locator) => locator.click({ timeout: 3000 });
    const mine = [...this.orders.values()].filter((o) => o.page === one.n && !o.drop);
    const readyDue = mine.filter((o) => o.record.confirmOk && !o.record.cancelled && !o.readyTap && !o.readyGaveUp && this.due(o, now, "readyDelay", o.tapped))
      .sort((a, b) => a.tapped - b.tapped)[0];
    // the app lets a press go that comes as a card has only just opened; nothing was sent, so the cashier presses again
    for (const o of mine) if (o.tapped && !o.record.tConfirm && now - o.tapped > 8000) { o.tapped = undefined; this.pressedAgain++; }
    if (look.window) { await page.keyboard.press("Escape"); return true; }
    if (look.ring) {
      const { button, disabled, name } = look.ring;
      const order = this.byName.get(name);
      const later = page.getByTestId("ring-later");   // not there while it says an order was cancelled
      if (one.leaveRing && await later.count()) { one.leaveRing = false; await press(later); return true; }
      if (disabled) return false;
      if (button === "ring-next" || button === "ring-open" || button === "ring-stop") { await press(page.getByTestId(button)); return true; }
      if (order && this.due(order, now, "confirmDelay", order.ring ?? order.firstNew)) { await press(page.getByTestId("ring-confirm")); return true; }
      // nothing to do on the red screen yet, while an order waits to be marked ready
      if (readyDue && await later.count()) { await press(later); return true; }
      return false;
    }
    if (look.tab !== "new") { await press(page.locator("#orders-tab-new")); return true; }
    const openCard = (id) => page.locator(`[data-testid="open-order"][data-order-key="${id}"]`);
    const rowOf = (id) => page.locator(`#orders-panel [data-testid="order-row"][data-order-key="${id}"]`);
    const openUp = async (id) => {
      if (!await openCard(id).count()) { await press(rowOf(id)); await sleep(350); }   // the app ignores a press in the first 300 ms
      return openCard(id);
    };
    const gone = mine.find((o) => o.cancelShown && !o.closed);
    if (gone) {
      gone.closed = true;
      const close = rowOf(gone.id).locator("xpath=..").getByTestId("close-order");
      if (await close.count()) await press(close.first());
      else if (await openCard(gone.id).count()) await press(openCard(gone.id).getByTestId("close-order"));
      return true;
    }
    const next = mine.filter((o) => o.firstNew && !o.tapped && !o.cancelShown && this.due(o, now, "confirmDelay", o.firstNew)).sort((a, b) => a.firstNew - b.firstNew)[0];
    if (next && !(readyDue && now - readyDue.tapped > readyDue.readyDelay + 10_000)) {
      await press((await openUp(next.id)).getByTestId("confirm-order"));
      return true;
    }
    if (readyDue) {
      await press(page.locator("#orders-tab-making"));
      try {
        await press((await openUp(readyDue.id)).getByTestId("cashier-ready"));
        await page.locator(`#orders-panel [data-order-key="${readyDue.id}"]`).first().waitFor({ state: "detached", timeout: 10_000 });
      } catch (error) {
        // the red screen may have covered the button: that is not a failed try. An order that is not in Making at all is
        // one, red screen or not, else it is tried for ever and the confirms wait behind it
        const gone = await page.locator('#orders-tab-making[aria-selected="true"]').count() && !await page.locator(`#orders-panel [data-order-key="${readyDue.id}"]`).count();
        if ((gone || !await page.locator('[role="alertdialog"]').count()) && (readyDue.readyTries = (readyDue.readyTries ?? 0) + 1) >= 3) readyDue.readyGaveUp = error.message.split("\n")[0];
      }
      await this.look(one);
      await press(page.locator("#orders-tab-new"));
      return true;
    }
    return false;
  }
  async work(one) {
    let failures = 0;
    while (!one.done) {
      let pressed = false;
      one.busy = true;
      try { pressed = await this.act(one); } catch (error) {
        if (one.done) break;
        // a new order's red screen came up over what was about to be pressed: answered next, as a cashier would
        const covered = await one.page.locator('[role="alertdialog"]').count().catch(() => 0);
        if (!covered && ++failures <= 20) this.stray.push({ page: one.n, error: `press failed: ${error.message.split("\n").slice(0, 12).join(" ").slice(0, 700)}` });
      }
      one.busy = false;
      await sleep(pressed ? 30 : 100);
    }
  }

  // ---- the two checks the pages get to themselves ----
  /** Until every order of these cafes is confirmed and marked ready, or cancelled. */
  async settle(seconds) {
    const end = Date.now() + seconds * 1000;
    // a background-tab order whose card never came has nothing left to press
    const open = () => [...this.orders.values()].filter((o) => !o.drop && !(o.background && !o.firstNew) && (o.record.status === undefined
      || (o.record.accepted && !o.record.cancelled && !o.readyTap && !o.readyGaveUp))).length;
    while (Date.now() < end && open()) await sleep(500);
    return open();
  }

  /** Many orders at once, then the cashier works through them: how quickly the page answers with a full list. */
  async burst(send) {
    const size = this.run.s.pageBurst;
    if (!size) return;
    log(`pages: burst of ${size} orders each`);
    for (const one of this.pages.values()) one.paused = true;
    for (let k = 0; k < size; k++) {
      for (const one of this.pages.values()) send(one.cafe, {});
      await sleep(1100);
    }
    await sleep(3000);
    // from New, the list itself, not the red screen
    for (const one of this.pages.values()) { one.leaveRing = true; one.paused = false; }
    await this.settle(60 + size * 4);
  }

  /** The Late badge: one order held back while the page is offline, then three left without an answer. */
  async lateCheck(send) {
    const { pageLateMin: minutes, pageOfflineS: offlineS, pageLateOrders: count } = this.run.s;
    if (!count) return;
    await this.settle(120);
    log(`pages: Late badge check (${offlineS} s offline, then ${minutes} min without an answer)`);
    const all = [...this.pages.values()];
    for (const one of all) {
      one.paused = true;
      while (one.busy) await sleep(100);
      one.offline = true;
      await one.page.evaluate(() => { window.__lt.offline = true; for (const socket of window.__lt.sockets) socket.close(); window.__lt.sockets.clear(); });
      await one.context.setOffline(true);
    }
    const delayed = all.map((one) => ({ one, record: send(one.cafe, { wantsCancel: false }) }));
    // held back on purpose: their wait is in the Late badge table, not in the timings
    for (const { record } of delayed) this.orders.get(record.id).delayed = true;
    await sleep(offlineS * 1000);
    for (const { one, record } of delayed) {
      await one.context.setOffline(false);
      await one.page.evaluate(() => { window.__lt.offline = false; window.dispatchEvent(new Event("online")); });
      one.offline = false;
      const arrived = Date.now();
      for (const held of one.held.splice(0)) this.deliver(one, held.id, held.data);
      this.lates.push({ id: record.id, kind: "delayed", arrived });
    }
    await sleep(3000);
    for (let k = 0; k < count; k++) for (const one of all) this.lates.push({ id: send(one.cafe, { wantsCancel: false }).id, kind: "waiting" });
    const end = Date.now() + minutes * 60_000 + 12_000;
    while (Date.now() < end) await sleep(500);
    for (const one of all) one.paused = false;
    await this.settle(90);
  }

  /** The tab goes to the background (the app then closes its connection), three orders come, and it is shown again: once
   * with their pushes handed to its service worker, once with none, as on a PC where notifications were never turned on
   * while the café's other phone gets the push. */
  async backgroundCheck(send) {
    const { pageHiddenS: seconds, pageHiddenOrders: count } = this.run.s;
    const desktops = [...this.pages.values()].filter((one) => one.device === "desktop");
    if (!desktops.length || !count) return;
    await this.settle(60);
    for (const withPush of [true, false]) {
      log(`pages: background tab on the desktop page, ${seconds} s, ${withPush ? "with" : "without"} pushes`);
      for (const one of desktops) {
        one.paused = true;
        while (one.busy) await sleep(100);
        one.noPush = !withPush;
        await this.visibility(one, true);
      }
      await sleep(1000);
      const sent = [];
      for (let k = 0; k < count; k++) {
        for (const one of desktops) {
          const record = send(one.cafe, { wantsCancel: false });
          sent.push({ one, id: record.id });
        }
        await sleep(2000);
      }
      await sleep(Math.max(0, seconds * 1000 - count * 2000));
      const shownAt = new Map();
      for (const one of desktops) {
        await this.look(one);
        shownAt.set(one, Date.now());
        await this.visibility(one, false);
      }
      // the app reads its history again every 20 s: longer than that
      const end = Date.now() + 30_000;
      while (Date.now() < end) { for (const one of desktops) await this.look(one); await sleep(200); }
      for (const { one, id } of sent) {
        const order = this.orders.get(id), shown = shownAt.get(one);
        // judged here: the other lists are about a page that was on screen
        order.background = true;
        this.hidden.push({ id, page: one.n + 1, pushesToThisPage: withPush, cardShown: order.firstNew !== undefined,
          cardWhileHidden: order.firstNew !== undefined && order.firstNew < shown, cardMsAfterTabShown: order.firstNew === undefined ? null : order.firstNew - shown,
          cardMsAfterOrder: order.firstNew === undefined ? null : order.firstNew - order.record.tSend, redScreen: order.ring !== undefined,
          accepted: order.record.accepted === true });
      }
      for (const one of desktops) { one.noPush = false; one.paused = false; }
      await this.settle(60);
    }
  }
  /** Headless Chromium never hides a page, so the page and its service worker are told. */
  async visibility(one, hidden) {
    await one.worker?.evaluate((value) => {
      self.ltHidden ??= new Set();
      if (!self.ltMatchAll) {
        self.ltMatchAll = self.clients.matchAll.bind(self.clients);
        self.clients.matchAll = async (options) => (await self.ltMatchAll(options)).map((client) => !self.ltHidden.has("all") ? client
          : { id: client.id, url: client.url, visibilityState: "hidden", postMessage: (...args) => client.postMessage(...args) });
      }
      self.ltHidden[value ? "add" : "delete"]("all");
    }, hidden);
    await one.page.evaluate((value) => {
      for (const [name, read] of [["visibilityState", () => (value ? "hidden" : "visible")], ["hidden", () => value]]) Object.defineProperty(document, name, { configurable: true, get: read });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
  }

  async close() {
    for (const one of this.pages.values()) { await this.look(one).catch(() => undefined); one.done = true; }
    await Promise.all([...this.pages.values()].map((one) => one.loop));
    await this.browser.close();
  }

  // ---- the judgement ----
  report(now) {
    const s = this.run.s;
    const all = [...this.orders.values()].filter((o) => o.record.accepted && !o.background);
    const stayed = all.filter((o) => !o.record.cancelled);
    const ids = (list) => list.map((o) => o.id);
    const from = (list, pick) => percentiles(list.map(pick).filter((v) => Number.isFinite(v)));
    const pages = [...this.pages.values()];
    const devices = [["all", () => true], ...[...new Set(pages.map((one) => one.device))].map((device) => [device, (n) => pages.find((one) => one.n === n)?.device === device])];
    const timings = (list) => ({
      "guest tap → first sign on the page": from(list.filter((o) => !o.delayed), (o) => firstSign(o) - o.record.tSend),
      "guest tap → card in New (New was open)": from(list.filter((o) => !o.delayed && this.newWasOpen(o)), (o) => o.firstNew - o.record.tSend),
      "guest tap → on the red screen": from(list.filter((o) => !o.delayed), (o) => o.ring - o.record.tSend),
      "guest tap → notification": from(list.filter((o) => !o.delayed), (o) => o.note - o.record.tSend),
      "Confirm → gone from New (painted)": from(list, (o) => o.confirmShown?.painted - o.confirmShown?.from),
      "Ready → gone from Making (painted)": from(list, (o) => o.readyShown?.painted - o.readyShown?.from),
      "guest cancel → shown on the page": from(list, (o) => o.cancelShown - o.record.tCancel),
    });
    const buckets = [["0-9 open", 0, 9], ["10-24 open", 10, 24], ["25 or more open", 25, Infinity]];
    const lateMs = s.pageLateMin * 60_000;
    const late = this.lates.map(({ id, kind, arrived }) => {
      const o = this.orders.get(id), sent = o.record.tSend;
      const after = (t, base) => t === undefined ? null : Math.round(t - base);
      const counted = (t) => t === undefined ? "badge never seen" : arrived === undefined ? undefined
        : t - arrived < 10_000 ? "the order's time" : Math.abs(t - arrived - lateMs) < 10_000 ? "its arrival at the page" : "unclear";
      return { id, page: o.page + 1, kind, arrivedAfterOrderMs: after(arrived ?? o.firstNew, sent), badgeInNewAfterOrderMs: after(o.lateNew, sent), badgeOnRingAfterOrderMs: after(o.lateRing, sent),
        ...(kind === "delayed" ? { newCountsFrom: counted(o.lateNew), ringCountsFrom: o.ring === undefined ? "not on the red screen" : counted(o.lateRing) } : {}) };
    });
    return {
      pages: this.pages.size, devices: pages.map((one) => one.device), lateMinutes: s.pageLateMin, orders: all.length, cancelled: all.length - stayed.length,
      mostOpenCards: pages.map((one) => one.max),
      missing: ids(all.filter((o) => firstSign(o) === undefined && !(o.record.cancelled && o.cancelShown === undefined))),
      noCardWithNewOpen: ids(all.filter((o) => !o.firstNew && !o.record.cancelled && this.newWasOpen(o))),
      newNotOpen: all.filter((o) => !o.delayed && o.record.screen.length && !this.newWasOpen(o)).length,
      duplicates: all.filter((o) => o.dups.length).map((o) => ({ id: o.id, where: o.dups })),
      cameBack: ids(all.filter((o) => o.back)),
      wrong: all.filter((o) => o.wrong.size).map((o) => ({ id: o.id, what: [...o.wrong] })),
      ringNotTriggered: ids(stayed.filter((o) => !o.ring && !o.soundAtCard)),
      noNotification: ids(stayed.filter((o) => !o.note)),
      cancelNotShown: ids(all.filter((o) => o.record.cancelled && o.firstNew && !o.cancelShown)),
      notConfirmedByPage: ids(stayed.filter((o) => !o.record.confirmOk)),
      notSeenInMaking: ids(stayed.filter((o) => o.readyGaveUp && !o.making)),
      notReady: stayed.filter((o) => o.record.confirmOk && !o.readyShown).map((o) => ({ id: o.id, why: o.readyGaveUp ?? "not reached" })),
      timingsMs: Object.fromEntries(devices.map(([device, on]) => [device, timings(all.filter((o) => on(o.page)))])),
      responsiveness: devices.flatMap(([device, on]) => buckets.map(([name, low, high]) => {
        const within = (e) => e.open >= low && e.open <= high && on(e.page);
        return { device, openCards: name,
          longTaskMs: percentiles(this.long.filter(within).map((e) => e.ms)),
          confirmToPaintMs: from(all.filter((o) => o.confirmShown && within({ ...o.confirmShown, page: o.page })).map((o) => o.confirmShown), (e) => e.painted - e.from),
          tabSwitchToPaintMs: from(this.tabs.filter(within), (e) => e.painted - e.from) };
      })),
      late,
      backgroundTab: this.hidden,
      ...(this.dropped.length ? { droppedOnPurpose: this.dropped } : {}),
      confirmPressedAgain: this.pressedAgain,
      errors: this.stray.slice(0, 30),
      screenshots: [...this.pages.values()].filter((one) => one.shotAt).map((one) => `cashier-page-${one.n + 1}.png`),
    };
  }
}
function firstSign(o) {
  const times = [o.ring, o.firstNew, o.counted].filter((t) => t !== undefined);
  return times.length ? Math.min(...times) : undefined;
}
const parse = (text) => { try { return text ? JSON.parse(text) : null; } catch { return null; } };
