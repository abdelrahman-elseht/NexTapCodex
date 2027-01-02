// Owns the staff-phone side of the journey specs: loyalty and cashier setup through the owner routes, a second browser
// context that behaves as a locked counter phone, and the delivery of pager orders to its screen. Excludes the guest page
// (journey-guest.ts) and the push sink itself (journey-push.ts).
//
// How an order reaches the counter screen locally: the Worker pushes it to the sink phone (journey-push.ts connectSinkToPage);
// the spec then hands the same payload to the open owner app as the service worker does, with a "nextap-pager-order"
// message (apps/owner/public/pager-sw.js builds it, apps/owner/counter-ring/store.ts reads it). Vite dev has no service worker.
import { expect, request as playwrightRequest, type APIRequestContext, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { createCafe, evidenceDir, ownerApi, ownerHeaders, ownerIdentity, OWNER_APP, WORKER, MOBILE, type Cafe, type CafeOptions, type Json } from "./journey-helpers";
import { connectSinkToPage, startPushSink, type PushOrder, type PushSink } from "./journey-push";

export type Staff = { cashierId: string; cashierName: string; cashierPin: string; managerId: string; managerName: string; managerPin: string };

/** Turns loyalty on and sets the program (stamps per free item etc.). Tier 3 only. */
export async function setLoyalty(request: APIRequestContext, cafe: Cafe, program: Partial<{ stampsNeeded: number; cooldownMinutes: number; cashierDailyCap: number; undoMinutes: number; groupStamps: "owner" | "members" }> = {}): Promise<void> {
  const result = await ownerApi(request, cafe).put("/loyalty/settings", {
    enabled: true, stampsNeeded: 5, rewardEn: "Free coffee", rewardAr: "قهوة مجانية", cooldownMinutes: 0, cashierDailyCap: 50, undoMinutes: 10,
    lineMode: "default", lineEn: "", lineAr: "", groupStamps: "owner", ...program,
  });
  expect(result.status, `loyalty settings: ${result.text}`).toBe(200);
}

/** One cashier and one manager with PINs (the limit below tier 3). */
export async function createStaff(request: APIRequestContext, cafe: Cafe, pins: { cashier?: string; manager?: string } = {}): Promise<Staff> {
  const owner = ownerApi(request, cafe);
  const cashierPin = pins.cashier ?? "4821";
  const managerPin = pins.manager ?? "9137";
  const cashierName = "Counter Sara";
  const managerName = "Manager Omar";
  const cashier = await owner.post<{ id: string }>("/loyalty/cashiers", { name: cashierName, role: "cashier", pin: cashierPin });
  expect(cashier.status, `cashier: ${cashier.text}`).toBe(201);
  const manager = await owner.post<{ id: string }>("/loyalty/cashiers", { name: managerName, role: "manager", pin: managerPin });
  expect(manager.status, `manager: ${manager.text}`).toBe(201);
  return { cashierId: cashier.json.id, cashierName, cashierPin, managerId: manager.json.id, managerName, managerPin };
}

/** Puts a phone into cashier mode (as the owner's "this phone is the counter" switch does) and returns its lock cookie. */
export async function lockCounterPhone(_request: APIRequestContext, cafe: Cafe, label = "E2E counter"): Promise<{ lockId: string; token: string }> {
  // a client of its own: the lock cookie must not stay in the shared client's cookie jar, or its later owner calls would count as a locked phone
  const client = await playwrightRequest.newContext();
  const result = await client.fetch(`${WORKER}/owner/businesses/${cafe.businessId}/pages/${cafe.pageId}/loyalty/counter-phones`, {
    method: "POST", headers: ownerHeaders, data: { label },
  });
  const text = await result.text();
  await client.dispose();
  expect(result.status(), `counter phone: ${text}`).toBe(201);
  const cookie = result.headersArray().filter((header) => header.name.toLowerCase() === "set-cookie").map((header) => header.value)
    .find((value) => value.startsWith("nextap_counter="));
  const token = cookie?.split(";")[0]?.slice("nextap_counter=".length) ?? "";
  expect(token.length, "counter lock cookie").toBeGreaterThan(19);
  return { lockId: (JSON.parse(text) as { id: string }).id, token };
}

/** Cashier route calls with the phone's lock cookie, as the cashier app sends them. */
export function counterApi(request: APIRequestContext, cafe: Cafe, token: string) {
  const base = `${WORKER}/owner/businesses/${cafe.businessId}/pages/${cafe.pageId}/counter`;
  const send = async <T = Json>(method: string, path: string, data?: unknown) => {
    const response = await request.fetch(`${base}${path}`, { method, headers: { ...ownerHeaders, cookie: `nextap_counter=${token}` }, ...(data === undefined ? {} : { data }) });
    const text = await response.text();
    let json = {} as T;
    try { json = JSON.parse(text) as T; } catch { /* empty */ }
    return { status: response.status(), json, text };
  };
  return {
    get: <T = Json>(path: string) => send<T>("GET", path),
    post: <T = Json>(path: string, data?: unknown) => send<T>("POST", path, data ?? {}),
  };
}

/** A second browser context that is a locked counter phone: its calls carry the lock cookie, the app starts in cashier mode. */
export async function openCounterPhone(browser: Browser, cafe: Cafe, token: string, options: { video?: string; ring?: boolean; clock?: boolean; viewport?: { width: number; height: number };
  /** `false`: the live connection never gets through, so the phone learns of another's answer only when it asks. */ live?: boolean } = {}): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({
    viewport: options.viewport ?? MOBILE, hasTouch: true, isMobile: true, reducedMotion: "no-preference",
    ...(options.video ? { recordVideo: { dir: evidenceDir(options.video), size: MOBILE } } : {}),
  });
  await context.addInitScript(({ ring }) => {
    localStorage.setItem("nextap-counter-mode", "1");
    if (ring) localStorage.setItem("nextap.owner.counterRing", "1");
  }, { ring: options.ring ?? true });
  if (options.clock) await context.clock.install({ time: new Date() });
  const page = await context.newPage();
  if (options.live === false) await page.routeWebSocket(/\/counter\/live/, (socket) => { void socket.close(); });
  // A route cannot touch a WebSocket: the live connection's handshake carries the phone's cookie and identity itself.
  await context.addCookies([{ name: "nextap_counter", value: token, url: OWNER_APP }]);
  await page.setExtraHTTPHeaders(ownerIdentity);
  await page.route(/https?:\/\/127\.0\.0\.1:4194\/.*/, async (route) => {
    const request = route.request();
    const source = new URL(request.url());
    if (!/\/(admin|owner|api|local)\//.test(source.pathname)) return route.continue();
    if (source.pathname.startsWith("/owner/") && request.headers().accept?.includes("text/html")) return route.continue();
    // One origin in production; here the app (4194) and the Worker (8787) differ, and the browser's Origin would make every
    // write (the PIN sign-in too) a cross-site write the Worker refuses (security/request-guards.ts), as local-worker.ts says.
    const sameOrigin = { origin: WORKER, "sec-fetch-site": "same-origin" };
    try {
      const upstream = await route.fetch({ url: `${WORKER}${source.pathname}${source.search}`, headers: { ...request.headers(), ...sameOrigin, ...ownerIdentity, cookie: `nextap_counter=${token}` } });
      await route.fulfill({ response: upstream });
    } catch (error) {
      if (page.isClosed()) return;
      throw error;
    }
  });
  await page.goto(`${OWNER_APP}/owner/`);
  return { context, page };
}

/**
 * Taps the cashier's name, then the PIN pad digits and OK. On a phone with the ring on, the app opens under the full-screen
 * "Tap anywhere to turn the ring on" (counter-ring-host.tsx, owner Dec 14) until one tap; a cashier taps it first, as here.
 */
export async function signInCashier(page: Page, name: string, pin: string): Promise<void> {
  const list = page.getByRole("region", { name: "Who is at the counter?" });
  // if the cashier list never shows, the error carries what the counter screen did show
  await list.waitFor({ timeout: 30_000 }).catch(async () => {
    throw new Error(`no cashier list on the counter screen; it shows:\n${(await page.locator("body").ariaSnapshot().catch(() => "")).slice(0, 2000)}`);
  });
  if (await page.evaluate((key) => localStorage.getItem(key) === "1", "nextap.owner.counterRing")) {
    const gate = page.getByTestId("counter-tap-gate");
    await gate.click();
    await expect(gate, "one tap turns the ring on").toBeHidden();
  }
  await list.getByRole("button", { name }).click();
  for (const digit of pin) await page.getByRole("button", { name: digit, exact: true }).click();
  await page.getByRole("button", { name: "OK", exact: true }).click();
}

/** The payload the Worker pushed, turned into the message the service worker sends the open app (see pager-sw.js). */
export function ringMessage(cafe: Cafe, push: PushOrder["payload"], receivedAt = Date.now()): Json {
  const table = String(push.table ?? "");
  const name = typeof push.name === "string" ? push.name : "";
  const items = Array.isArray(push.items) ? push.items : [];
  const orderId = typeof push.o === "string" ? push.o : "";
  const mode = push.m === "delivery" || push.m === "pickup" ? push.m : "";
  const pr = push.pr && typeof push.pr === "object" ? push.pr as Record<string, number> : null;
  const order: Json = { table, name, items, note: typeof push.note === "string" ? push.note : "", truncated: 0, receivedAt,
    ...(orderId ? { id: orderId } : {}), ...(mode ? { mode } : {}),
    ...(pr ? { prices: { subtotal: pr.s, service: pr.sv || 0, tax: pr.tx || 0, delivery: pr.df || 0, total: pr.t, currency: (push.pr as { c?: string }).c } } : {}),
    ...(typeof push.ph === "string" ? { phone: push.ph } : {}), ...(!mode && Number.isInteger(push.g) ? { groupStamps: push.g } : {}),
    ...(push.s === 1 ? { stamp: true } : {}), ...(!mode && push.l === 1 ? { stampByPhone: true } : {}),
    ...(push.gf === 1 || push.gf === 2 ? { gift: push.gf === 1 ? "used" : "missed" } : {}),
    ...(Array.isArray(push.of) ? { offers: push.of, offerMinors: push.om } : {}),
    ...(Array.isArray(push.lc) ? { card: { stamps: push.lc[0], needed: push.lc[1], ready: push.lc[2], taken: push.lc[3],
      ...(Array.isArray(push.lg) ? { gift: { en: push.lg[0], ar: push.lg[1] } } : {}) } } : {}) };
  const bytes = Buffer.from(JSON.stringify(order), "utf8").toString("base64url");
  const url = `/owner/businesses/${cafe.businessId}/pages/${cafe.pageId}/pager-devices#order=${bytes}`;
  const where = mode ? (mode === "delivery" ? "Delivery" : "Pickup") : `Table ${table}`;
  return {
    type: "nextap-pager-order", tag: `pager-${mode || table}-${Date.now()}-${orderId || Math.random().toString(36).slice(2, 10)}`,
    title: `${where}${name ? ` · ${name}` : ""}`, body: items.map((item) => `${(item as Json).q ?? 1} x ${(item as Json).n ?? ""}`).join("\n") || "New order", url, test: false,
  };
}

/** Hands one pushed order to the open counter phone, the way the service worker does. */
export async function deliverToCounter(page: Page, cafe: Cafe, push: PushOrder["payload"], receivedAt?: number): Promise<void> {
  const data = ringMessage(cafe, push, receivedAt);
  await page.evaluate((message) => { navigator.serviceWorker.dispatchEvent(new MessageEvent("message", { data: message })); }, data);
}

/** Arms the ring (the phone needs one tap before it may play sound) if the tap gate is on screen. */
export async function armRing(page: Page): Promise<void> {
  const gate = page.getByTestId("counter-tap-gate");
  if (await gate.isVisible().catch(() => false)) await gate.click();
}

/**
 * A published café whose orders reach a local pager phone (the sink). Close the sink in a finally block.
 * Default: tier 3 with Pro, 8 tables, language switch on, on-site, pickup and delivery.
 */
export async function createLiveCafe(request: APIRequestContext, options: CafeOptions = {}): Promise<{ cafe: Cafe; sink: PushSink }> {
  const cafe = await createCafe(request, { tier: 3, menu: 12, tables: 8, languageSwitch: true, ...options });
  const sink = await startPushSink();
  connectSinkToPage(cafe.pageId, sink, { label: "E2E counter phone" });
  return { cafe, sink };
}
