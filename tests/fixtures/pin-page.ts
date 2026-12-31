// The customer page's gift PIN screens in a real browser, from the files: a bare page with the page's stylesheets, zoomed as
// the page is on a narrow phone, the server's answers given by the test. No server runs. The answers are made by the server's
// own code and types (below), so their shapes cannot drift from it.
import { readFileSync } from "node:fs";
import type { Browser, Page } from "@playwright/test";
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "../../workers/phase1-foundation/src/domain/errors";
import type { AskAnswer } from "../../workers/phase1-foundation/src/domain/loyalty-gift-ask";
import type { GiftApplied } from "../../workers/phase1-foundation/src/domain/loyalty-gift-counter";
import { tryPin } from "../../workers/phase1-foundation/src/domain/loyalty-pin";
import { guestStatus } from "../../workers/phase1-foundation/src/domain/loyalty-win";
import { OrderBook } from "../../workers/phase1-foundation/src/domain/order-book";
import { ASK_MS, type GiftAsk } from "../../workers/phase1-foundation/src/domain/order-book-ask";
import type { GiftEnd, OrderGift } from "../../workers/phase1-foundation/src/domain/order-book-gift";
import type { OrderSql } from "../../workers/phase1-foundation/src/domain/order-book-schema";
import { PAGE_CURRENCIES } from "../../workers/phase1-foundation/src/domain/profile-visitor-settings";

const SITE = new URL("../../workers/phase1-foundation/public/profile-assets/site/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, SITE), "utf8");
const escapeLine = /globalThis\.SiteEscape = .*;/.exec(read("catalog-data.js"))?.[0] ?? "";

export type Call = { path: string; body: Record<string, unknown> };
export type Api = (path: string, body: Record<string, unknown>) => [number, unknown] | undefined;
export type PinPage = { page: Page; calls: Call[]; api: (next: Api) => void; errors: string[] };

const GIFT: [string, string] = ["Free coffee", "قهوة مجانية"];
/** A cashier's request with `left` ms to answer (0 or less: its time is over), as the order's row keeps it. */
export const asking = (left = 9 * 60_000): GiftAsk => ({ i: "c1", n: "Sara", g: GIFT, t: 12000, w: 8000, c: "EGP", at: Date.now() + left - ASK_MS });
/** The gift staff put on that order, as its row keeps it; `s`: what became of it. */
const onOrder = (s?: GiftEnd): OrderGift => ({ c: "card1", g: "gift0001", u: 0, m: 4000, n: GIFT, k: { i: "c1", n: "Sara", t: 8000 },
  x: { prices: { subtotal: 12000, service: 0, tax: 0, delivery: 0, total: 12000, currency: "EGP" } }, ...(s ? { s } : {}) });

/** The status the order's own phone is told, by the route and over the live connection: the server's guestView on the order's
 * row. `gift`: staff put it on, then what became of it ("on": nothing yet). `ago`: how long ago it was confirmed and ready. */
export async function status(row: { done?: true; ignored?: true; cancelled?: "guest" | "staff"; ask?: GiftAsk; gift?: GiftEnd | "on"; ready?: true; ago?: number } = {}) {
  const now = Date.now(), then = now - (row.ago ?? 60_000);
  const kept = { state: row.ignored ? "ignored" : row.done || row.cancelled ? "done" : "waiting", guest_cancelled: row.cancelled === "guest" ? 1 : 0, device_key: "phone",
    closed_at: then, stamped: null, note: null, staff: row.cancelled === "staff" ? then : null, ready: row.ready ? then : null, minutes: null, due: null, start: null,
    created_at: then, started: null, gift: row.gift ? JSON.stringify(onOrder(row.gift === "on" ? undefined : row.gift)) : null,
    gift_ask: row.ask ? JSON.stringify(row.ask) : null, scanned: 0, got: null };
  const sql: OrderSql = { all: <T>() => Promise.resolve([kept] as T[]), run: () => Promise.resolve(0) };
  // a request whose time is over is asked for as it was while it still stood
  return guestStatus((await new OrderBook(sql, "p1").guestView("o1", "phone", row.ask ? Math.min(now, row.ask.at) : now))!);
}

/** POST …/use with a right PIN (routes/loyalty-pin.ts): what it picks of the applied gift. */
export function used(state: GiftApplied["state"] = "held") {
  const applied: GiftApplied = { ok: true, state, gift: { en: GIFT[0], ar: GIFT[1] }, totalMinor: 8000, beforeMinor: 12000, offMinor: 4000, currency: "EGP" };
  const { gift, totalMinor, currency } = applied;
  return { applied: true, state, gift, totalMinor, currency };
}
/** A refusal as the app answers it (index.ts domainErrorResponse); the codes of `use` are the server's own list. */
export const refused = (error: Extract<AskAnswer, { ok: false }>["error"] | "wrong_pin" | "internal_error" | "rate_limited") => ({ error });
/** A locked number: what the server's own try of a PIN throws, `minutes` before the lock ends. */
export async function locked(minutes: number) {
  const until = Date.now() + minutes * 60_000;
  const statement = (sql: string) => ({ bind: () => ({ first: () => Promise.resolve(sql.startsWith("INSERT") ? null : { locked_until: until }) }) });
  const error = await tryPin({ prepare: statement } as unknown as D1Database, "secret", "b1", "key", "2468", new Date()).catch((thrown: unknown) => thrown);
  if (!(error instanceof DomainError)) throw new Error("not locked");
  return [error.status, { error: error.code, ...error.details }] as [number, unknown];
}

/** A kept order token of one number; `seed` picks the number. */
export const token = (seed: string) => seed.repeat(64).slice(0, 64);

export async function pinPage(browser: Browser, options: { lang?: "en" | "ar"; width?: number; height?: number; storage?: Record<string, unknown>; scripts: string[]; stamps?: boolean }): Promise<PinPage> {
  const { lang = "en", width = 390, height = 760, storage = {}, scripts } = options, ar = lang === "ar";
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: "reduce", hasTouch: true });
  const page = await context.newPage(), calls: Call[] = [], errors: string[] = [];
  let answer: Api = () => undefined;
  page.on("pageerror", (error) => { errors.push(String(error)); });
  const stamps = options.stamps ? `<section class="cart-card"><div class="cart-line">${ar ? "هديتك جاهزة" : "Your free item is ready"}</div><p class="cart-desc">${ar ? "اعرض الكود للكاشير لتحصل عليها" : "Show your code to the cashier to get it"}</p><p>${ar ? "قهوة مجانية" : "Free coffee"}</p><div class="cart-line">${ar ? "أختامك" : "Your stamps"}<p class="cart-desc">2 / 5</p></div></section>` : "";
  const html = `<!doctype html><html lang="${lang}" dir="${ar ? "rtl" : "ltr"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,minimum-scale=1">
<link rel="stylesheet" href="/profile-assets/site/site.css">${ar ? '<link rel="stylesheet" href="/profile-assets/site/site-rtl.css">' : ""}</head><body><div class="app"><div id="page-cart" style="position:absolute;inset:0;overflow:auto;padding:16px;background:#f6f1ee"><div id="cart-orders"></div><div id="cart-stamps">${stamps}</div></div></div>
<script>(() => { const a = document.querySelector('.app'), z = Math.min(1, innerWidth / 390); a.dataset.scale = z; a.style.zoom = z; a.style.height = innerHeight / z + 'px'; a.style.left = innerWidth / (2 * z) - 195 + 'px'; })();
${escapeLine}
globalThis.SiteCopy = { t: key => (${JSON.stringify(ar ? { Close: "إغلاق" } : {})})[key] || key };
globalThis.__nextapSiteData = { publicPageSlug: 'cafe', currency: '${PAGE_CURRENCIES.EGP[lang]}', currencyCode: 'EGP', catalog: { pageId: 'p1' } };
globalThis.seen = [];
globalThis.SiteStamps = reply => { seen.push(reply ?? null); };
</script>${scripts.map((name) => `<script src="/profile-assets/site/${name}.js"></script>`).join("")}</body></html>`;
  await context.addInitScript((kept) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    for (const [key, value] of Object.entries(kept)) localStorage.setItem(key, typeof value === "string" ? value : JSON.stringify(value));
  }, storage);
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/") return route.fulfill({ contentType: "text/html; charset=utf-8", body: html });
    const file = /^\/profile-assets\/site\/([a-z-]+\.(js|css))$/.exec(url.pathname);
    if (file) return route.fulfill({ contentType: file[2] === "js" ? "text/javascript; charset=utf-8" : "text/css; charset=utf-8", body: read(file[1]!) });
    if (url.pathname.startsWith("/api/")) {
      const body = JSON.parse(route.request().postData() || "{}") as Record<string, unknown>;
      calls.push({ path: url.pathname, body });
      const [status, json] = answer(url.pathname, body) ?? [404, {}];
      return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(json) });
    }
    return route.fulfill({ status: 404, body: "" });
  });
  // no live connection: order-ready.js then checks by itself, and nothing leaves this machine
  await context.routeWebSocket(/.*/, (socket) => { void socket.close(); });
  await page.goto("https://cafe.test/");
  return { page, calls, errors, api: (next) => { answer = next; } };
}
