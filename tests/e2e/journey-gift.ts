// Owns what the customer-gift journeys (journey-j13*.spec.ts) share: a live café whose stamp card gives a gift that comes off
// the bill, the customer's phone and the cashier's phone in either language, orders sent from the real cart and rung at the
// counter, and the watch for page errors, refused requests and sideways overflow. Excludes the journeys themselves.
//
// Set-up only goes straight to the Worker (stamps that fill a card, the first order's Confirm, the owner's order limits);
// what a journey tests is done on the screens.
import { expect, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import { armRing, counterApi, createLiveCafe, createStaff, deliverToCounter, lockCounterPhone, openCounterPhone, ringMessage, setLoyalty, signInCashier, type Staff } from "./journey-cashier";
import { MOBILE, OWNER_APP, ownerApi, republish, uid, type Cafe } from "./journey-helpers";
import { addItem, fillWho, openGuest, tab, waitReady } from "./journey-guest";
import { waitForPushes, type PushOrder, type PushSink } from "./journey-push";

export type Lang = "en" | "ar";
export const ITEM: Record<Lang, string> = { en: "Flat white", ar: "فلات وايت" };
export const PIN = "2580";
export const NEW_PIN = "3692";
export const WRONG_PIN = "2468";
export const number = () => `0115${String(Math.floor(Math.random() * 9_000_000) + 1_000_000)}`;

/** Arabic digits and the Arabic decimal mark as Latin ones, so amounts compare across both apps. */
export const latin = (text: string) => text.replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660)).replace(/٫/g, ".");
/** Every amount with two decimals in a text, in order. */
export const amounts = (text: string) => [...latin(text).replace(/,/g, "").matchAll(/\d+\.\d\d/g)].map((match) => Number(match[0]));

// ---------------------------------------------------------------- errors and layout
export type Watch = {
  see: (page: Page, who: string) => void;
  /** A refused request the journey means to cause. */
  expected: (pattern: RegExp) => void;
  check: () => void;
};

/** Page errors, requests that failed and answers of 400 or more, on every watched page. A request a reload or a closed page
 * dropped (ERR_ABORTED) is not a failure. */
export function watch(): Watch {
  const errors: string[] = [], refused: string[] = [], allowed: RegExp[] = [];
  return {
    see: (page, who) => {
      page.on("pageerror", (error) => errors.push(`${who}: ${error.message.slice(0, 300)}`));
      page.on("requestfailed", (one) => {
        const why = one.failure()?.errorText ?? "";
        if (!why.includes("ERR_ABORTED")) refused.push(`${who}: ${one.method()} ${new URL(one.url()).pathname} ${why}`);
      });
      page.on("response", (one) => {
        if (one.status() >= 400) refused.push(`${who}: ${one.status()} ${one.request().method()} ${new URL(one.url()).pathname}`);
      });
    },
    expected: (pattern) => { allowed.push(pattern); },
    check: () => {
      expect(errors, "page errors").toEqual([]);
      expect(refused.filter((line) => !allowed.some((pattern) => pattern.test(line))), "requests that failed").toEqual([]);
    },
  };
}

/** Nothing scrolls the page sideways, and nothing inside `selector` leaves the screen on either side. */
export async function fits(page: Page, selector = "body"): Promise<void> {
  const out = await page.evaluate((scope) => {
    const bad: string[] = [];
    if (document.documentElement.scrollWidth > window.innerWidth + 1) bad.push(`page ${document.documentElement.scrollWidth} in ${window.innerWidth}`);
    for (const element of document.querySelectorAll<HTMLElement>(`${scope}, ${scope} :is(button, input, p, span, bdi, label, dt, dd, h1, h2, a)`)) {
      const box = element.getBoundingClientRect();
      if (!box.width || !box.height || element.closest("[hidden], [inert], .sr-only, .carousel, [data-carousel]")) continue;
      if (box.left < -1 || box.right > window.innerWidth + 1) bad.push(`${element.tagName}.${String(element.className).slice(0, 30)} ${Math.round(box.left)}..${Math.round(box.right)} of ${window.innerWidth}`);
    }
    return bad.slice(0, 5);
  }, selector);
  expect(out, `sideways overflow in ${selector}`).toEqual([]);
}

// ---------------------------------------------------------------- the café
export type Shop = {
  cafe: Cafe; sink: PushSink; staff: Staff; lang: Lang; watched: Watch;
  /** A signed-in cashier for set-up, on a locked phone of its own. */
  setup: ReturnType<typeof counterApi>;
};

/** A published café: 3 stamps make a gift of half the bill; the owner's limits let one phone send one order after another. */
export async function giftShop(request: APIRequestContext, lang: Lang, options: Parameters<typeof createLiveCafe>[1] = {}): Promise<Shop> {
  const { cafe, sink } = await createLiveCafe(request, { name: `Gift ${uid()}`, menu: 4, ...options });
  const staff = await createStaff(request, cafe);
  await setLoyalty(request, cafe, { stampsNeeded: 3, rewardEn: "Half price order", rewardAr: "طلب بنصف السعر", gift: { kind: "deal", deal: { kind: "order_off", pct: 50 } } } as never);
  const limits = await ownerApi(request, cafe).put("/order-limits", { tableWaitingMax: 10, phoneGapMinutes: 0 });
  expect(limits.status, `order limits: ${limits.text}`).toBe(200);
  await republish(request, cafe);
  const lock = await lockCounterPhone(request, cafe, "Setup phone");
  const setup = counterApi(request, cafe, lock.token);
  expect((await setup.post("/sign-in", { cashierId: staff.cashierId, pin: staff.cashierPin })).status).toBeLessThan(300);
  return { cafe, sink, staff, lang, watched: watch(), setup };
}

export async function giveStamps(shop: Shop, phone: string, count: number): Promise<void> {
  for (let stamp = 0; stamp < count; stamp += 1) {
    const given = await shop.setup.post("/stamp", { phone, idempotencyKey: crypto.randomUUID() });
    expect(given.status, `stamp: ${given.text}`).toBeLessThan(300);
  }
}

export type CardNow = { stamps: number; rewardsReady: number; rewardsRedeemed: number; held?: unknown };
export async function cardNow(shop: Shop, phone: string): Promise<CardNow> {
  const found = await shop.setup.post<{ card: CardNow }>("/lookup", { phone });
  expect(found.status, found.text).toBeLessThan(300);
  return found.json.card;
}

/** A first order with the number, confirmed with its stamp, so the number has a card: all set-up, no screen. Its card token. */
export async function earlierOrder(request: APIRequestContext, shop: Shop, phone: string): Promise<string> {
  const sent = await request.post(`http://127.0.0.1:8787/api/pager/${shop.cafe.slug}`, { data: {
    idempotencyKey: crypto.randomUUID(), mode: "dine_in", tableNumber: "8", customerName: "Before", phone, items: [{ name: "Flat white", quantity: 1 }],
  } });
  expect(sent.status(), await sent.text()).toBe(202);
  const answer = await sent.json() as { orderId: string; cardToken: string };
  const done = await shop.setup.post(`/orders/${answer.orderId}`, { action: "done", stamp: {} });
  expect(done.status, done.text).toBeLessThan(300);
  return answer.cardToken;
}

export async function setPinByRoute(request: APIRequestContext, shop: Shop, token: string, pin = PIN): Promise<void> {
  const set = await request.post(`http://127.0.0.1:8787/api/loyalty/pin/${shop.cafe.slug}/set`, { data: { token, pin } });
  expect(set.status(), await set.text()).toBe(200);
}

// ---------------------------------------------------------------- the customer's phone
export type PhoneOptions = { width?: number; clock?: boolean; who?: string };

export async function customerPhone(browser: Browser, shop: Shop, options: PhoneOptions = {}) {
  const context = await browser.newContext({ viewport: { width: options.width ?? MOBILE.width, height: MOBILE.height }, hasTouch: true, isMobile: true,
    locale: shop.lang === "ar" ? "ar-EG" : "en-US" });
  if (options.clock) await context.clock.install({ time: new Date() });
  const page = await context.newPage();
  shop.watched.see(page, options.who ?? "customer");
  await openGuest(page, shop.cafe.slug, shop.lang);
  return { context, page };
}

export async function reopen(page: Page): Promise<void> {
  await page.reload();
  await waitReady(page);
}

/** A stamp's film over the page is watched to its end and closed. */
export async function closeFilm(page: Page, wait = 0): Promise<void> {
  const film = page.locator('[role="dialog"][data-at]');
  if (wait) await film.waitFor({ timeout: wait }).catch(() => undefined);
  if (!(await film.count())) return;
  await expect(film).toHaveAttribute("data-at", "done", { timeout: 30_000 });
  await film.getByRole("button", { name: /^(Done|Close|تم|إغلاق)$/ }).first().click();
  await expect(film).toHaveCount(0, { timeout: 15_000 });
}

/** One item in the cart and a table order with the number, from the real cart; the receipt is closed. The order's id. */
export async function orderFromCart(page: Page, shop: Shop, details: { table: string; name: string; phone: string; item?: boolean }): Promise<string> {
  if (details.item !== false) await addItem(page, ITEM[shop.lang]);
  await tab(page, 2).click();
  await page.locator("#table-number").fill(details.table);
  await fillWho(page, details.name, details.phone);
  const answered = page.waitForResponse((one) => one.request().method() === "POST" && new URL(one.url()).pathname === `/api/pager/${shop.cafe.slug}`);
  await page.locator("#cart-summary .cart-confirm").click();
  const answer = await answered;
  expect(answer.status(), await answer.text()).toBe(202);
  const { orderId } = await answer.json() as { orderId: string };
  await page.locator(".cf-overlay").waitFor({ timeout: 15_000 });
  await page.locator(".cf-done").click();
  await expect(page.locator(".cf-overlay")).toHaveCount(0, { timeout: 10_000 });
  return orderId;
}

/** "I got it" (or "OK" on a cancelled order) on the order card, then the thanks closed as a guest closes it. The stamps card is
 * hidden under an open order and its thanks, so it shows once they are gone. */
export async function received(page: Page): Promise<void> {
  const got = page.locator('#cart-orders [data-got="1"]');
  await got.scrollIntoViewIfNeeded();
  await got.click();
  await expect(got).toHaveCount(0);
  await reopen(page);
  await tab(page, 2).click();
  await closeFilm(page, 1_500);
  const thanks = page.locator("#cart-orders .oc-thanks");
  if (await thanks.waitFor({ timeout: 5_000 }).then(() => true, () => false)) {
    const nope = thanks.locator('[data-oc="nope"]');
    if (await nope.count()) await nope.click();
    await thanks.locator('[data-oc="close"]').click();
    await expect(thanks).toHaveCount(0);
  }
  await expect(page.locator("#cart-stamps")).toBeVisible({ timeout: 20_000 });
}

/** The PIN fields of a window, filled and sent. */
export async function typePin(page: Page, dialog: string, fields: Record<string, string>): Promise<void> {
  for (const [name, value] of Object.entries(fields)) await page.locator(`${dialog} input[name="${name}"]`).fill(value);
  await page.locator(`${dialog} button[type="submit"]`).click();
}

// ---------------------------------------------------------------- the cashier's phone
export type Till = Awaited<ReturnType<typeof tillPhone>>;

/** A locked counter phone with the ring on, its person signed in, in the shop's language. */
export async function tillPhone(browser: Browser, request: APIRequestContext, shop: Shop, options: { manager?: boolean; clock?: boolean; who?: string } = {}) {
  const lock = await lockCounterPhone(request, shop.cafe, "Front counter");
  const { context, page } = await openCounterPhone(browser, shop.cafe, lock.token, { ring: true, clock: options.clock === true });
  shop.watched.see(page, options.who ?? "till");
  const { staff } = shop;
  await signInCashier(page, options.manager ? staff.managerName : staff.cashierName, options.manager ? staff.managerPin : staff.cashierPin);
  await expect(page.getByTestId("cashier-bottom")).toBeVisible({ timeout: 15_000 });
  if (shop.lang === "ar") {
    await page.evaluate(() => localStorage.setItem("nextap.owner.locale", "ar"));
    await reopenTill(page);
  }
  return { context, page, lock };
}

export async function reopenTill(page: Page): Promise<void> {
  await page.reload();
  const gate = page.getByTestId("counter-tap-gate");
  await expect(page.getByTestId("cashier-bottom").or(gate).first()).toBeVisible({ timeout: 20_000 });
  await armRing(page);
  await expect(page.getByTestId("cashier-bottom")).toBeVisible({ timeout: 15_000 });
}

export const orderTab = (page: Page, which: "new" | "making" | "ready") => page.getByRole("tab").nth(["new", "making", "ready"].indexOf(which));

/** The order's push reaches the open counter phone as the service worker hands it over, and is kept in the phone's order store. */
/** Returns the address the order's notification opens. */
export async function ringAtTill(page: Page, shop: Shop, orderId: string): Promise<string> {
  let push: PushOrder["payload"] | undefined;
  for (let count = 1; !push; count += 1) push = (await waitForPushes(shop.sink, count)).map((entry) => entry.payload).find((payload) => payload.o === orderId);
  const link = String((ringMessage(shop.cafe, push) as { url: string }).url);
  const kept = JSON.parse(Buffer.from(link.slice(link.indexOf("#order=") + 7), "base64url").toString("utf8")) as { id: string };
  await page.evaluate((row) => new Promise<void>((done, fail) => {
    const open = indexedDB.open("nextap-orders", 1);
    open.onupgradeneeded = () => { open.result.createObjectStore("orders", { keyPath: "k" }).createIndex("at", "receivedAt"); };
    open.onerror = () => fail(open.error);
    open.onsuccess = () => {
      const change = open.result.transaction("orders", "readwrite");
      change.objectStore("orders").put(row);
      change.oncomplete = () => { open.result.close(); done(); };
      change.onerror = () => fail(change.error);
    };
  }), { ...kept, k: kept.id, b: shop.cafe.businessId, p: shop.cafe.pageId });
  await deliverToCounter(page, shop.cafe, push);
  await armRing(page);
  return link;
}

/** A tap on the order's notification. */
export async function openNotification(page: Page, link: string): Promise<void> {
  await page.goto(new URL(link, OWNER_APP).href);
  const gate = page.getByTestId("counter-tap-gate");
  await expect(page.getByTestId("cashier-bottom").or(gate).first()).toBeVisible({ timeout: 20_000 });
  await armRing(page);
}

/** Leaves the ringing screen with the order still in New. */
export async function leaveRing(page: Page): Promise<void> {
  const later = page.getByTestId("ring-later");
  await expect(later).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(500);
  await later.click();
  await expect(page.getByRole("alertdialog")).toBeHidden();
}

export const openOrder = (page: Page) => page.getByTestId("open-order");

/** "Use" beside "Has a gift", then both totals the panel shows: now and with the gift. */
export async function lookAtGift(page: Page): Promise<[number, number]> {
  await page.getByTestId("use-gift").click();
  const panel = page.getByTestId("gift-panel");
  await expect(panel.locator("dd")).toHaveCount(2, { timeout: 15_000 });
  await panel.scrollIntoViewIfNeeded();
  const [now, less] = amounts((await panel.locator("dl").innerText()));
  expect(now! > less! && less! > 0, `totals ${now} then ${less}`).toBe(true);
  return [now!, less!];
}
