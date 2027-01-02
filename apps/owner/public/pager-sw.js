/* The owner app's one service worker: pager notifications, plus keeping the app's hashed files on the phone. */
/* global self, URL, TextEncoder, btoa, caches, fetch, Request, Response, MessageChannel, setTimeout, clearTimeout, IDBKeyRange */
/* Map: PRECACHE (filled at build) · install/activate/message (app files, update) · fetch (cache-first for listed files; offline misses return an old cached file or 504;
   an owner page opened with no connection gets this version's saved app page) · push (asks an open app in counter mode to ring first; keeps the order in this phone's history; a guest's cancel marks it there) · held order (one that rang no phone, handed over by the open app, kept the same way) · live order (a new one the open app got before its push, kept the same way and given back to ring) · notificationclick. Pushes reach the registration, not a worker version, so an update keeps the pager. */

// The build (apps/owner/precache-plugin.ts) replaces this line with the app's hashed JS/CSS files. In `vite dev` it stays
// empty, so nothing is cached and every request goes to the network as before.
const PRECACHE = { version: "dev", files: [] };
const CACHE_PREFIX = "nextap-owner-app-";
const CACHE_NAME = `${CACHE_PREFIX}${PRECACHE.version}`;
const LISTED = new Set(PRECACHE.files);
// The app's page (index.html). Saved at install with this version's files, and used only when a page can't be loaded
// because the phone has no connection: online, every open still asks the server which files are current.
const SHELL = "/owner/";

// The app's own page: a 200 HTML answer that was not redirected (a sign-in redirect or an error page is not the app).
// The page preview (/preview) is the Worker's page of the guest site, not the app.
const isAppPage = (path, response) => Boolean(response) && response.status === 200 && !response.redirected
  && (response.type === "basic" || response.type === "default") && !path.endsWith("/preview")
  && String(response.headers.get("content-type") || "").includes("text/html");

// Shown only offline before the app page was ever saved on this phone.
const offlinePage = () => new Response('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
  + '<title>NexTap</title></head><body style="margin:0;min-height:100vh;display:grid;place-items:center;font:16px system-ui,sans-serif;text-align:center;padding:24px;box-sizing:border-box">'
  + '<div><p><b>No connection</b><br>Open the app again once the phone is online.</p><p dir="rtl"><b>لا يوجد اتصال</b><br>افتح التطبيق مرة أخرى عند عودة الإنترنت.</p>'
  + '<button onclick="location.reload()" style="font:inherit;padding:12px 20px;border-radius:12px;border:1px solid #999;background:#fff">Try again · حاول مرة أخرى</button></div></body></html>',
{ status: 503, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });

self.addEventListener("install", (event) => {
  if (!PRECACHE.files.length) return;
  // Each file is saved on its own and a failed one is skipped (fetched from the network when needed), so a dropped 3G
  // connection never fails the install: a failed install would leave no worker, and "Connect this device" needs one.
  // "default" lets a file the page has just loaded come from the browser's HTTP cache instead of a second download.
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => Promise.all([...PRECACHE.files.map((path) =>
    cache.match(path).then((hit) => hit || fetch(new Request(path, { cache: "default", credentials: "same-origin" }))
      .then((response) => (response.ok ? cache.put(path, response) : undefined)))
      .catch(() => undefined)),
  // Asked for as a page (Accept: text/html), the way the browser asks: a plain fetch reaches the API side instead and gets
  // no page, which left nothing to open offline. A sign-in redirect or an error is not the app's page, so it is not kept.
  fetch(new Request(SHELL, { cache: "no-cache", credentials: "same-origin", headers: { accept: "text/html" } }))
    .then((response) => (isAppPage(SHELL, response) ? cache.put(SHELL, response) : undefined))
    .catch(() => undefined)])));
  // No skipWaiting here: an open app keeps its own version (and its files) until the owner taps "Update" or closes it.
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((names) => Promise.all(names
    .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
    .map((name) => caches.delete(name)))));
});

self.addEventListener("message", (event) => {
  // Sent by the app's "Update" button; only then does a waiting new version take over (the app reloads itself).
  if (event.data && event.data.type === "nextap-owner-app-update") self.skipWaiting();
  // An order that rang no phone, handed over by the open app (unrung/keep.ts): kept in this phone's history the same way as
  // a pushed one. No notification: the app is on screen and shows it.
  // "nextap-live-order": a new order the open app got over its connection, before its push.
  const keep = event.data?.type === "nextap-held-order" ? keepHeld : event.data?.type === "nextap-live-order" ? keepLive : null;
  if (keep && event.ports?.[0]) event.waitUntil(keep(event.data.payload ?? {}).then((reply) => event.ports[0].postMessage(reply)));
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  // Only the listed hashed files: index.html, API calls, sign-in redirects, photos and the image encoders go to the network
  // untouched, so the app always gets fresh data and the current file list.
  if (request.method !== "GET" || !LISTED.size) return;
  const url = new URL(request.url);
  if (request.mode === "navigate") {
    if (url.origin !== self.location.origin || !url.pathname.startsWith(SHELL)) return;
    // Network as before; every app page that loads also refreshes the saved copy, so the phone has one even when the
    // install could not fetch it. Only a failed load (no connection) uses the saved page, so the app opens offline and
    // shows what it can (order history is on the phone). It never fails: with no saved page yet it shows a small
    // "no connection" page instead of Safari's "can't open the page" error.
    event.respondWith(fetch(request).then((response) => {
      if (isAppPage(url.pathname, response)) {
        const copy = response.clone();
        event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(SHELL, copy)).catch(() => undefined));
      }
      return response;
    }).catch(() => caches.open(CACHE_NAME).then((cache) => cache.match(SHELL)).catch(() => undefined)
      .then((hit) => hit || offlinePage())));
    return;
  }
  if (url.origin !== self.location.origin || !LISTED.has(url.pathname)) return;
  const offlineFile = () => caches.match(url.pathname).then((hit) => hit || new Response("", { status: 504, headers: { "cache-control": "no-store" } }))
    .catch(() => new Response("", { status: 504, headers: { "cache-control": "no-store" } }));
  event.respondWith(caches.open(CACHE_NAME).then((cache) => cache.match(url.pathname).then((hit) => hit
    || fetch(request).then((response) => {
      if (response.ok) cache.put(url.pathname, response.clone()).catch(() => undefined);
      return response;
    }).catch(offlineFile))).catch(() => fetch(request).catch(offlineFile)));
});

// Same as apps/owner/clip-words.ts (a worker cannot import it): text over `max` letters is cut at a word and ends with "…".
function clipWords(value, max) {
  const letters = Array.from(value);
  if (letters.length <= max) return value;
  const room = letters.slice(0, Math.max(1, max - 1));
  let space = /\s/.test(letters[room.length]) ? room.length : room.length - 1;
  while (space > 0 && !/\s/.test(letters[space])) space--;
  return `${(space > 0 ? room.slice(0, space) : room).join("").replace(/[\s,;:،]+$/u, "")}…`;
}

/** "Due today, 8:00 PM", when a booked order is wanted, on this phone's clock; "" for an order for now. */
function dueText(due, ar) {
  if (!Number.isSafeInteger(due) || due <= 0) return "";
  const at = new Date(due), time = new Intl.DateTimeFormat(ar ? "ar-EG" : "en-US", { hour: "numeric", minute: "2-digit", hour12: true }).format(due);
  const days = Math.round((new Date(due).setHours(12, 0, 0, 0) - new Date().setHours(12, 0, 0, 0)) / 864e5);
  const day = days <= 0 ? (ar ? "اليوم" : "today") : days === 1 && at.getHours() < 5 ? (ar ? "الليلة" : "tonight") : days === 1 ? (ar ? "غدًا" : "tomorrow")
    : new Intl.DateTimeFormat(ar ? "ar-EG" : "en-GB", { weekday: "short", day: "numeric", month: "short" }).format(due);
  return ar ? `مطلوب ${day}، ${time}` : `Due ${day}, ${time}`;
}

const safeId = (value) => typeof value === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(value);

/** One order as this phone keeps and shows it, from what a push carries (also what the server holds for an order that rang no phone). */
function readOrder(payload) {
  const isTest = payload.kind === "test";
  const table = String(payload.table ?? "");
  const name = typeof payload.name === "string" ? payload.name : "";
  const items = Array.isArray(payload.items) ? payload.items : [];
  // Delivery and pickup orders (`m`) carry the guest's WhatsApp number (`ph`), the address or pickup time (`ad`), and `s` when
  // staff can stamp the order with one tap. The number stays in the notification and the order card only.
  const mode = payload.m === "delivery" || payload.m === "pickup" ? payload.m : "";
  const phone = typeof payload.ph === "string" && /^\d{7,15}$/.test(payload.ph) ? payload.ph : "";
  // `f`: this guest phone had an order ignored by staff, or kept hitting the order limits, in the last day.
  const flagged = !isTest && payload.f === 1;
  const repeat = !isTest && payload.r === 1;
  const note = typeof payload.note === "string" ? payload.note : "";
  // `of`: the checkout offers on the order, one line each; on a priced order `om` holds their amounts in the same order and
  // `pr` the server's totals (routes/pager.ts, domain/order-pricing.ts), so staff charge the server's total
  const offerList = Array.isArray(payload.of) ? payload.of.slice(0, 6) : [];
  const offers = offerList.filter((line) => typeof line === "string" && line);
  const minor = (value) => Number.isSafeInteger(value) && value >= 0 && value < 1e9;
  const offerMinors = offers.length === offerList.length && Array.isArray(payload.om) && payload.om.slice(0, 6).length === offerList.length && payload.om.slice(0, 6).every(minor) ? payload.om.slice(0, 6) : null;
  const pr = payload.pr && typeof payload.pr === "object" ? payload.pr : null;
  // `lc`: the customer's loyalty card before this order: stamps, stamps needed, free items ready, free items taken; `lg`: the ready one's name [en, ar]
  const lc = Array.isArray(payload.lc) && payload.lc.length === 4 && payload.lc.every(minor) && payload.lc[1] > 0 ? payload.lc : null;
  const lg = lc && lc[2] > 0 && Array.isArray(payload.lg) && payload.lg.length === 2 && payload.lg.every((one) => typeof one === "string" && one) ? payload.lg.map((one) => clipWords(one, 60)) : null;
  const prices = pr && minor(pr.s) && minor(pr.t) && ["sv", "tx", "df"].every((key) => pr[key] === undefined || minor(pr[key])) && typeof pr.c === "string" && /^[A-Z]{3}$/.test(pr.c)
    ? { subtotal: pr.s, service: pr.sv || 0, tax: pr.tx || 0, delivery: pr.df || 0, total: pr.t, currency: pr.c } : null;
  const orderId = typeof payload.o === "string" && /^[0-9a-f-]{36}$/.test(payload.o) ? payload.o : "";
  const order = isTest ? null : { table, name, items: items.slice(0, 40), note, truncated: Number(payload.truncated) || 0, receivedAt: Math.min(Date.now(), Number(payload.at) || Date.now()),
    ...(orderId ? { id: orderId } : {}), ...(flagged ? { flagged: true } : {}), ...(repeat ? { repeat: true } : {}), ...(offers.length ? { offers } : {}),
    ...(offerMinors ? { offerMinors } : {}), ...(prices ? { prices } : {}),
    ...(mode ? { mode } : {}), ...(phone ? { phone } : {}), ...(typeof payload.ad === "string" && payload.ad ? { details: payload.ad } : {}),
    ...(mode === "delivery" && typeof payload.bu === "string" && payload.bu ? { building: clipWords(payload.bu, 100) } : {}),
    ...(mode === "delivery" && typeof payload.di === "string" && payload.di ? { instructions: payload.di } : {}), ...(payload.s === 1 ? { stamp: true } : {}), ...(lc ? { card: { stamps: lc[0], needed: lc[1], ready: lc[2], taken: lc[3], ...(lg ? { gift: { en: lg[0], ar: lg[1] } } : {}) } } : {}), ...(!mode && payload.l === 1 ? { stampByPhone: true } : {}),
    // `g`: a group order; its stamp also stamps this many other guests' cards (their names never come to staff)
    ...(!mode && Number.isInteger(payload.g) && payload.g > 0 && payload.g <= 30 ? { groupStamps: payload.g } : {}),
    // `gf`: the guest's loyalty gift: 1 is on the order (the first of the offers), 2 was asked for and not available
    ...(payload.gf === 1 || payload.gf === 2 ? { gift: payload.gf === 1 ? "used" : "missed" } : {}),
    // `ri`: the minutes of the guest's countdown after a confirm
    ...(Number.isInteger(payload.ri) && payload.ri > 0 && payload.ri <= 240 ? { readyInMinutes: payload.ri } : {}),
    // `lt`, `ls`: booked for later: when the guest wants it and when staff should start (ms)
    ...(mode && Number.isSafeInteger(payload.lt) && Number.isSafeInteger(payload.ls) ? { due: payload.lt, start: payload.ls } : {}) };
  return { order, orderId, mode, flagged, repeat, note, offers, prices, table, name };
}

/** The history's record of an order: keyed by its id, so the same order is kept once, with the business and page it belongs to. */
const historyRecord = (order, orderId, payload) => ({ ...order, k: orderId || `${order.receivedAt}-${Math.random().toString(36).slice(2)}`,
  b: safeId(payload.b) ? payload.b : "", p: safeId(payload.p) ? payload.p : "" });

/** An order that rang no phone: kept like a pushed one. `kept` is true only when it is in this phone's history; `cancelled`
 * when the guest had cancelled it before. */
async function keepHeld(payload) {
  const { order, orderId } = readOrder(payload);
  if (!orderId || !order) return { kept: false };
  // `unrung`: it may be hours old, so the cashier's New keeps it longer than a pushed one (orders/tabs.ts)
  const record = { ...historyRecord(order, orderId, payload), unrung: true };
  const cancelled = await keepOrder(record);
  return cancelled === undefined || cancelled === null ? { kept: false } : { kept: true, cancelled: cancelled === true || calledOff.has(orderId), order, b: record.b, p: record.p };
}

/** A new order from the app's connection: kept like a pushed one. `ring` is what the app rings and lists; none when it was
 * cancelled or answered here before, or the page's counter mode rings for table orders only. */
async function keepLive(payload) {
  const { order, orderId, title, body, tag, data, quiet, words } = noticeOf(payload);
  if (!orderId || !order) return { kept: false };
  // `missed`: the phone was away when it came (unrung/catch-up.ts), so it may be hours old: New keeps it as long as one that rang no phone
  const record = historyRecord(order, orderId, payload);
  const said = await keepOrder(payload.missed === 1 ? { ...record, unrung: true } : record);
  if (said === undefined || said === null) return { kept: false };
  if (said !== false || quiet || calledOff.has(orderId)) return { kept: true };
  return { kept: true, ring: { type: "nextap-pager-order", tag, title, body: body || words.order, url: data.open, test: false } };
}

// Orders whose cancel push this worker got: the order's own push may still be on its way, or about to show.
const calledOff = new Set();

// Words follow the phone's language: Arabic phones get Arabic, every other phone English.
function wordsOfPhone() {
  const ar = String(self.navigator?.language ?? "").toLowerCase().startsWith("ar");
  const words = ar ? { test: "اختبار الرنين", table: "طاولة", order: "طلب جديد", flag: "تحقق: قد يكون طلبًا مزعجًا", repeat: "قد يكون طلبًا مكررًا", delivery: "توصيل", pickup: "استلام", note: "ملاحظة",
    more: (n) => `المزيد من الأصناف: ${n}`, total: "الإجمالي", gone: "لم يعد في القائمة", not_on_menu: "ليس في القائمة", sold_out: "نفد", off_time: "خارج وقت تقديمه", option: "اختيار ناقص أو ليس في القائمة", unchecked: "لم يتم التحقق من السعر والاختيارات" }
    : { test: "Test ring", table: "Table", order: "New order", flag: "Check: possible spam", repeat: "Possible repeat", delivery: "Delivery", pickup: "Pickup", note: "Note",
      more: (n) => `+${n} more ${n === 1 ? "item" : "items"}`, total: "Total", gone: "No longer on the menu", not_on_menu: "Not on the menu", sold_out: "Sold out", off_time: "Outside its menu time", option: "Choice missing or not on the menu", unchecked: "Price and choices not checked" };
  return { ar, words };
}

// A tap opens an order on the page that sent it. Ids are checked so the address stays inside the owner app.
const pagePathOf = (payload) => safeId(payload.b) && safeId(payload.p)
  ? `/owner/businesses/${payload.b}/pages/${payload.p}/pager-devices` : "/owner/";

/** An order's notification and the order as this phone keeps it: from a push, or from the same content the open app got over
 * its connection (the held-order and live-order messages above). */
function noticeOf(payload) {
  const { order, orderId, mode, flagged, repeat, note, offers, prices, table, name } = readOrder(payload);
  const isTest = payload.kind === "test";
  const { ar, words } = wordsOfPhone();
  // One item per line, so the notification reads as a list on the lock screen. A priced order's line the page no longer
  // offers (`x`) says why; it is left out of the total.
  // Names (up to the server's 80 letters) show whole; an option list, address or building too long for a lock screen is cut at a word with "…".
  const summary = (Array.isArray(payload.items) ? payload.items : []).map((item) => `${item.q ?? 1} × ${item.n ?? ""}${Array.isArray(item.o) && item.o.length ? ` (${clipWords(item.o.join(", "), 120)})` : ""}${["gone", "sold_out", "off_time", "option", "not_on_menu", "unchecked"].includes(item.x) ? ` ⚠ ${words[item.x]}` : ""}`).concat(Number(payload.truncated) > 0 ? [words.more(Number(payload.truncated))] : []).join("\n");
  // `q`: the owner set counter mode to ring for table orders only, and this is a delivery or pickup order. It still comes
  // as a normal notification and is kept in order history; an open app in counter mode does not ring or list it.
  const quiet = !isTest && payload.q === 1;
  // A delivery's address (street and area, then building / floor / apartment) or a pickup's time, so the lock screen shows where it goes.
  const place = mode ? [payload.ad, mode === "delivery" ? payload.bu : ""].filter((part) => typeof part === "string" && part).join(" · ") : "";
  const total = prices ? `${words.total}: ${(prices.total / 100).toFixed(2)} ${prices.currency}` : "";
  const body = isTest ? words.test : [flagged ? words.flag : "", repeat ? words.repeat : "", mode ? dueText(payload.lt, ar) : "", clipWords(place, 300), total, summary, ...offers, note ? `${words.note}: ${note}` : ""].filter(Boolean).join("\n");
  const where = mode ? words[mode] : `${words.table} ${table}`;
  const title = isTest ? words.test : `${flagged ? "⚠ " : ""}${where}${name ? ` · ${name}` : ""}`;
  // One notification per order: two orders from the same table, or ten that arrive in the same millisecond, must not
  // replace each other (the counter list and catch-up also tell orders apart by this tag).
  const tag = `pager-${mode || table || "test"}-${Date.now()}-${orderId || Math.random().toString(36).slice(2, 10)}`;
  const data = { url: pagePathOf(payload), order };
  // For counter mode: an app that was hidden when this arrived rings for it once it is back on screen (it reads the
  // notification list), so it needs the order's address and when it came.
  try { data.open = orderUrl(data); } catch { data.open = ""; }
  data.at = Date.now();
  data.test = isTest;
  if (quiet) data.quiet = true;
  return { order, orderId, where, title, body, tag, data, quiet, words };
}

self.addEventListener("push", (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch { payload = {}; }
  const isTest = payload.kind === "test";
  const { ar, words } = wordsOfPhone();
  const pagePath = pagePathOf(payload);
  // The guest cancelled a waiting order (routes/pager.ts /cancel): close that order's notification and say so. A tap opens the
  // order as cancelled. The tag does not start with "pager-", so counter mode neither rings for it nor lists it.
  const sayCancelled = (id, where, order) => self.registration.showNotification(ar ? `${where}: ألغى العميل الطلب` : `${where}: guest cancelled`, {
    body: ar ? "ألغى العميل هذا الطلب قبل تأكيده. لا تحضّره." : "The guest cancelled this order before it was confirmed. Don't make it.",
    tag: `nextap-cancel-${id || Date.now()}`, data: { url: pagePath, ...(order ? { order: { ...order, cancelled: true } } : {}) } });
  // Time to start on a booked order (order-book-reminders.ts): again every few minutes until someone presses "Start making" in the app,
  // which closes this notification (later/store.ts). An open app that rings for it keeps the phone silent. The tag does not start with
  // "pager-", so it is no new order.
  if (payload.kind === "start") {
    const id = typeof payload.o === "string" && /^[0-9a-f-]{36}$/.test(payload.o) ? payload.o : "";
    const what = payload.m === "pickup" ? "pickup" : "delivery", name = typeof payload.name === "string" ? clipWords(payload.name, 40) : "", items = Number(payload.n) || 0;
    event.waitUntil(askOpenAppToRing({ type: "nextap-start-order", id }).catch(() => false).then((ringing) =>
      self.registration.showNotification(ar ? `حان وقت التحضير: ${what === "pickup" ? "استلام" : "توصيل"}${name ? ` · ${name}` : ""}` : `Time to start: ${what}${name ? ` for ${name}` : ""}`, {
        body: [dueText(payload.lt, ar), items > 0 ? (ar ? `عدد الأصناف: ${items}` : `${items} ${items === 1 ? "item" : "items"}`) : ""].filter(Boolean).join("\n"), dir: ar ? "rtl" : "auto", lang: ar ? "ar" : "en", icon: "/icon-192.png", tag: `nextap-start-${id}`, renotify: true,
        ...(ringing ? { silent: true } : { vibrate: [250, 100, 250, 100, 500] }), requireInteraction: true, data: { url: pagePath } })));
    return;
  }
  if (payload.kind === "cancel") {
    const id = typeof payload.o === "string" && /^[0-9a-f-]{36}$/.test(payload.o) ? payload.o : "";
    const where = payload.m === "delivery" || payload.m === "pickup" ? words[payload.m] : `${words.table} ${String(payload.table ?? "")}`;
    if (id) calledOff.add(id);
    // the kept order is marked and open screens are told, so their cards and the ring change at once
    const kept = id ? keepCancelled(id, payload) : Promise.resolve(null);
    const marked = id ? kept.then(() => tellOpenApps({ type: "nextap-order-marks", cancelled: [id] })).catch(() => undefined) : null;
    event.waitUntil(Promise.all([marked, self.registration.getNotifications().then(async (shown) => {
      let order = null;
      for (const shownOne of shown) if (id && shownOne.data?.order?.id === id) { order = order || shownOne.data.order; shownOne.close(); }
      // no longer on screen: the copy this phone kept (a slow store never holds the notice back), else what the push says
      if (id && !order) order = await Promise.race([kept, new Promise((done) => setTimeout(() => done(null), 1000))])
        || { id, table: String(payload.table ?? ""), ...(payload.m === "delivery" || payload.m === "pickup" ? { mode: payload.m } : {}), name: "", items: [], receivedAt: 0 };
      return sayCancelled(id, where, order);
    })]));
    return;
  }
  const { order, orderId, where, title, body, tag, data, quiet } = noticeOf(payload);
  // Order history (apps/owner/order-history/): this phone keeps the order for itself; nothing goes to a server.
  const kept = order ? keepOrder(historyRecord(order, orderId, payload)) : null;
  event.waitUntil((async () => {
    // The guest's cancel got here first (pushes can arrive out of order): say so, and never ring or offer Confirm for it.
    // A store that does not answer soon never holds the order back.
    const before = kept ? await Promise.race([kept, new Promise((done) => setTimeout(() => done(false), 1000))]) : false;
    if (orderId && (calledOff.has(orderId) || before === true)) { await sayCancelled(orderId, where, order); await kept; return; }
    // Answered on this phone before the push came (it arrived over the app's connection first): shown without a sound, as
    // iPhone needs a notification for every push, and never rung or listed again.
    const answered = before === "answered";
    if (answered) data.answered = true;
    // An owner app open on screen with counter mode on rings on a loop itself; then this notification is silent so the
    // phone never plays two sounds. It is still shown: iPhone needs a notification for every push.
    let ringing = false;
    try { ringing = answered || quiet ? answered : await askOpenAppToRing({ type: "nextap-pager-order", tag, title, body: body || words.order, url: data.open, test: isTest }); }
    catch { ringing = false; }
    // Nothing rings for it, so an open cashier screen is told the order is kept and lists it at once (orders/use-orders.ts)
    // instead of at its next read.
    // `false`: saved, and not cancelled (keepOrder); nothing is said when this phone could not or may not keep it.
    const told = !ringing && kept ? kept.then((said) => said === false ? tellOpenApps({ type: "nextap-order-kept" }) : undefined).catch(() => undefined) : null;
    await self.registration.showNotification(title, {
      body: body || words.order,
      dir: ar ? "rtl" : "auto",
      lang: ar ? "ar" : "en",
      icon: "/icon-192.png",
      tag,
      renotify: true,
      // Chrome refuses a vibration pattern on a silent notification.
      ...(ringing ? { silent: true } : { vibrate: [250, 100, 250, 100, 500] }),
      requireInteraction: true,
      data,
    });
    // cancelled while this one was on its way to the screen
    if (orderId && calledOff.has(orderId)) for (const shownOne of await self.registration.getNotifications()) if (shownOne.tag === tag) shownOne.close();
    await kept;
    await told;
  })());
});

// Kept in IndexedDB on this phone only, for ORDER_DAYS days and at most ORDER_MAX orders (oldest go first). Never rejects,
// so a full or blocked store can't stop the notification. The app reads it in order-history/store.ts (same names).
// `byGuest`: the guest cancelled it while it waited. `stub`: that news came before the order, which replaces the stub.
// A "signed-out" row (order-history/store.ts, written at sign-out) means this phone keeps no order; its alerts still show.
const ORDER_DAYS = 60;
const ORDER_MAX = 5000;
function inOrders(work) {
  return new Promise((done) => {
    let result = false;
    // `work` calls found() with what the caller should get back (true when it names nothing); false when it never does
    const open = self.indexedDB?.open("nextap-orders", 1);
    if (!open) { done(); return; }
    open.onupgradeneeded = () => open.result.createObjectStore("orders", { keyPath: "k" }).createIndex("at", "receivedAt");
    open.onerror = () => done();
    open.onsuccess = () => {
      try {
        const tx = open.result.transaction("orders", "readwrite");
        tx.oncomplete = () => { open.result.close(); done(result); };
        // a failed store gives back nothing, so a caller can tell that from "kept"
        tx.onerror = tx.onabort = () => { open.result.close(); done(); };
        work(tx.objectStore("orders"), (value = true) => { result = value; });
      } catch { done(); }
    };
  });
}

/** Resolves true when the guest had cancelled this order before it got here, "answered" when this phone had it and answered it,
 * null when a signed-out phone keeps nothing. */
function keepOrder(record) {
  return inOrders((store, cancelled) => {
    let row;
    store.get(record.k).onsuccess = (read) => { row = read.target.result; };
    store.get("signed-out").onsuccess = (note) => {
      // null: not kept, and not a failure either
      if (note.target.result) { cancelled(row?.byGuest ? true : null); return; }
      if (row?.byGuest) {
        cancelled();
        if (row.stub) store.put({ ...record, state: "cancelled", byGuest: true });
      }
      else if (row?.state) cancelled("answered");
      // it rang no phone: a copy that came over the connection stays in New as long (orders/tabs.ts)
      else if (record.unrung && row) store.put({ ...row, unrung: true });
      // A repeated push of the same order keeps the first copy and its Done/Stamped mark.
      else store.add(record).onerror = (event) => { event.preventDefault(); event.stopPropagation(); };
      const old = store.index("at");
      old.openKeyCursor(IDBKeyRange.upperBound(Date.now() - ORDER_DAYS * 864e5)).onsuccess = (event) => {
        const cursor = event.target.result;
        if (cursor) { store.delete(cursor.primaryKey); cursor.continue(); }
      };
      store.count().onsuccess = (event) => {
        let extra = event.target.result - ORDER_MAX;
        if (extra > 0) old.openKeyCursor().onsuccess = (next) => {
          const cursor = next.target.result;
          if (cursor && extra-- > 0) { store.delete(cursor.primaryKey); cursor.continue(); }
        };
      };
    };
  });
}

/** Marks a kept order as cancelled by the guest. An order this phone already answered keeps its answer. Resolves the kept
 * order, or nothing when this phone never had it. */
function keepCancelled(orderId, payload) {
  return inOrders((store, found) => {
    store.get(orderId).onsuccess = (read) => {
      const row = read.target.result;
      if (row && !row.stub) {
        const order = { ...row };
        for (const kept of ["k", "b", "p", "state", "byGuest"]) delete order[kept];
        found(order);
      }
      if (!row) store.put({ k: orderId, id: orderId, b: String(payload.b ?? ""), p: String(payload.p ?? ""), receivedAt: Date.now(), state: "cancelled", byGuest: true, stub: true });
      else if (!row.state && !row.readyAt && !row.gotAt) store.put({ ...row, state: "cancelled", byGuest: true });
    };
  });
}

// Counter mode (apps/owner/counter-ring/): asks each visible owner window whether it will ring for this order. A window
// answers "ringing" only once its sound has started; no answer within RING_ANSWER_MS counts as no.
const RING_ANSWER_MS = 500;
async function askOpenAppToRing(message) {
  if (typeof MessageChannel !== "function") return false;
  const root = new URL("/owner/", self.location.origin).href;
  const windows = (await self.clients.matchAll({ type: "window", includeUncontrolled: true }))
    .filter((client) => client.visibilityState === "visible" && typeof client.url === "string" && client.url.startsWith(root));
  if (!windows.length) return false;
  return new Promise((resolve) => {
    let waiting = windows.length;
    const timer = setTimeout(() => resolve(false), RING_ANSWER_MS);
    const settle = (ringing) => {
      if (ringing) { clearTimeout(timer); resolve(true); return; }
      waiting -= 1;
      if (waiting === 0) { clearTimeout(timer); resolve(false); }
    };
    for (const client of windows) {
      const channel = new MessageChannel();
      channel.port1.onmessage = (answer) => settle(answer.data === "ringing");
      try { client.postMessage(message, [channel.port2]); } catch { settle(false); }
    }
  });
}

async function tellOpenApps(message) {
  const root = new URL("/owner/", self.location.origin).href;
  for (const client of await self.clients.matchAll({ type: "window", includeUncontrolled: true })) {
    if (typeof client.url === "string" && client.url.startsWith(root)) client.postMessage(message);
  }
}

// The order travels only inside the notification: it is put in the address after `#`, which never reaches a server,
// and the owner app shows it only once the owner's own sign-in and access to that page are confirmed.
function orderUrl(data) {
  const base = new URL(data?.url || "/owner/", self.location.origin);
  // only this app's own owner pages: a link to another site is never opened from a notification
  if (base.origin !== self.location.origin || !base.pathname.startsWith("/owner/")) return new URL("/owner/", self.location.origin).href;
  if (data?.order) {
    const bytes = new TextEncoder().encode(JSON.stringify(data.order));
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    base.hash = `order=${btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
  }
  return base.href;
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const target = orderUrl(event.notification.data);
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if (client.url.startsWith(new URL("/owner/", self.location.origin).href) && "focus" in client) {
        // An open owner app moves to the order itself; it stays signed in, so no new sign-in is asked.
        client.postMessage({ type: "nextap-pager-open", url: target });
        await client.focus();
        return;
      }
    }
    await self.clients.openWindow(target);
  })());
});
