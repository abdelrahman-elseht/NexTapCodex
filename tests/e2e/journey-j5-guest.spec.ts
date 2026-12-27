// Journey J5: the guest. Browse, search and filter, language switch, item window, quantities, table order -> receipt with the
// order code, delivery order -> WhatsApp handoff (intercepted), Wi-Fi, ordering together, open or closed. Each test makes its
// own café (tier 4) and its own local pager phone, so a guest order really reaches a "staff phone" and the pushed order is
// checked. Evidence: ...\product-s7\journey-j5-guest\ (video for the main order).
import { expect, test } from "@playwright/test";
import { counterApi, createLiveCafe, createStaff, lockCounterPhone, setLoyalty } from "./journey-cashier";
import { evidenceDir, isPhoneProject, MOBILE, ownerApi, record, republish, saveVideo, shot, uid, WORKER } from "./journey-helpers";
import { addItem, cartBadge, interceptWhatsApp, openGuest, sendTableOrder, stampText, tab, topLayout, waitReady } from "./journey-guest";
import { waitForPushes } from "./journey-push";

const SPEC = "journey-j5-guest";

test.use({ viewport: MOBILE, hasTouch: true, isMobile: true, video: { mode: "on", size: MOBILE }, reducedMotion: "no-preference" });
test.beforeEach(() => { test.skip(!isPhoneProject(test.info()), "Journeys run once on the 390x844 phone project."); });
test.beforeAll(() => { evidenceDir(SPEC); });

const money = (text: string) => Number((/(\d+(?:\.\d{2}))/.exec(text) ?? [])[1] ?? "NaN");

test("J5 guest browses, searches, filters, orders at a table and the staff phone gets the order and the guest an order code", async ({ page, request }) => {
  test.slow();
  const { cafe, sink } = await createLiveCafe(request, { name: `Guest Cafe ${uid()}` });
  try {
    await openGuest(page, cafe.slug);
    await shot(page, SPEC, "01-home");

    // browse: search and category pills with 12 items in 4 categories. Each category shows its first 2 items until SEE
    // MORE (catalog.js PREVIEW_COUNT), so 8 show and all 12 are on the page.
    await tab(page, 1).click();
    await expect.poll(() => page.locator(".product").count(), { timeout: 15_000 }).toBeGreaterThanOrEqual(12);
    await expect.poll(() => page.locator(".product:visible").count(), { timeout: 15_000 }).toBe(8);
    // the search forgives one typo (owner, Dec 11), so "flat" also finds "Iced caramel latte" (flat -> lat-te); the
    // whole name finds only Flat white
    await page.locator("#search").fill("flat white");
    await expect.poll(() => page.locator(".product:visible").count()).toBe(1);
    await expect(page.locator(".product:visible").first()).toContainText("Flat white");
    await shot(page, SPEC, "02-search-flat");
    await page.locator("#search").fill("zzzz-no-such-item");
    await expect.poll(() => page.locator(".product:visible").count()).toBe(0);
    await page.locator("#search").fill("");
    await expect.poll(() => page.locator(".product:visible").count()).toBe(8);
    // in "All" a category shows 2 items and a SEE MORE button until it is tapped
    await expect.poll(() => page.locator('.see-more[aria-expanded="false"]:visible').count()).toBeGreaterThan(0);
    const chip = page.locator("#chips button").filter({ hasText: "Bakery" }).first();
    await chip.click();
    // a chosen category shows all its items at once (Bakery has 3) and hides SEE MORE
    await expect.poll(() => page.locator(".product:visible").count()).toBe(3);
    await expect(page.locator(".see-more:visible")).toHaveCount(0);
    await shot(page, SPEC, "03-filter-bakery");
    await page.locator("#chips button").first().click();

    // item window, quantities, cart badge
    await addItem(page, "Flat white", 2);
    await addItem(page, "Butter croissant", 1);
    expect(await cartBadge(page)).toBe("3");
    await tab(page, 2).click();
    await expect(page.locator("#cart-items .cart-item")).toHaveCount(2);
    await shot(page, SPEC, "04-cart-two-lines");

    // table order: the form asks for table and name, then the receipt shows Sent
    await page.locator("#cart-summary .cart-confirm").click({ force: true });
    await expect.poll(() => page.locator("#table-number").getAttribute("aria-invalid")).toBe("true");
    await sendTableOrder(page, { table: "5", name: "Mona", note: "No sugar please" });
    await expect.poll(() => stampText(page), { timeout: 15_000 }).toBe("Sent");
    const total = money(await page.locator(".cf-total").first().innerText());
    await shot(page, SPEC, "05-receipt-sent");

    // the staff phone got the order, with the right table, name, lines and the server's total
    const pushes = await waitForPushes(sink, 1);
    const order = pushes[0]!.payload as { table?: string; name?: string; items?: Array<{ n: string; q: number }>; pr?: { t: number }; note?: string };
    expect(order.table).toBe("5");
    expect(order.name).toBe("Mona");
    expect(order.items?.map((item) => `${item.q} x ${item.n}`).sort()).toEqual(["1 x Butter croissant", "2 x Flat white"]);
    expect(order.note).toBe("No sugar please");
    expect(order.pr?.t, "the pushed total in minor units equals the receipt total").toBe(Math.round(total * 100));

    // the order code for the waiter (tier 2 and up) is on the receipt
    const codeButton = page.locator("[data-cf-code]");
    await expect(codeButton).toBeVisible();
    // a tap while the receipt is still printing only skips the film (609b406a): tap once its layers are gone
    await expect(page.locator(".cf-overlay :is(.cf-shell, .cf-gap, .cf-face, .cf-deck, .cf-air)")).toHaveCount(0);
    await codeButton.click();
    await expect(page.locator("dialog[open] canvas, dialog[open] svg, dialog[open] img").first()).toBeVisible({ timeout: 10_000 });
    await shot(page, SPEC, "06-order-code");
    record(SPEC, "table-order", { receiptTotal: total, pushedTotalMinor: order.pr?.t, pushesReceived: pushes.length, lines: order.items?.length });
    await saveVideo(page, SPEC, "j5-guest-table-order");
  } finally {
    await sink.close();
  }
});

test("J5 delivery order shows the WhatsApp handoff with the right text and total, and the staff phone gets it once", async ({ page, request, context }) => {
  test.slow();
  const { cafe, sink } = await createLiveCafe(request, { name: `Delivery Cafe ${uid()}` });
  try {
    const whatsapp = await interceptWhatsApp(context);
    await openGuest(page, cafe.slug);
    await addItem(page, "Flat white", 1);
    await tab(page, 2).click();
    await page.locator('#cart-receive [data-mode="1"], .cart-seg[data-mode="1"]').first().click();
    await expect(page.locator("#cart-details")).toContainText(/address/i);
    await page.locator("#cart-address").fill("12 Abu El Feda Street, Zamalek");
    await page.locator("#cart-building").fill("Floor 2, apartment 4");
    await page.locator("#cart-name").fill("Mona");
    await page.locator("#cart-phone").fill("01155500123");
    await page.locator("#cart-summary .cart-confirm").click();
    await page.locator("[data-cf-count]").waitFor({ state: "visible", timeout: 15_000 });
    const link = page.locator("a.cf-done");
    const href = await link.getAttribute("href");
    expect(href).toMatch(/^https:\/\/(?:wa\.me|api\.whatsapp\.com)\//);
    const receiptTotal = money(await page.locator(".cf-total").first().innerText());
    await shot(page, SPEC, "07-delivery-receipt");
    await link.click();
    await expect.poll(() => whatsapp.urls.length, { timeout: 15_000 }).toBeGreaterThan(0);
    const url = new URL(whatsapp.urls[0]!);
    const text = url.searchParams.get("text") ?? "";
    expect(url.pathname + url.search).toContain("201550000001");
    expect(text).toContain("Flat white");
    expect(text).toContain("Abu El Feda");
    expect(text).toContain(receiptTotal.toFixed(2));
    const pushes = await waitForPushes(sink, 1);
    const pushed = pushes[0]!.payload as { m?: string; ph?: string; ad?: string; pr?: { t: number } };
    expect(pushed.m).toBe("delivery");
    expect(String(pushed.ph)).toMatch(/1155500123$/);
    expect(pushed.ad).toContain("Abu El Feda");
    expect(pushed.pr?.t).toBe(Math.round(receiptTotal * 100));
    await page.waitForTimeout(2_500);
    expect(sink.received.length, "the order reaches the staff phone once").toBe(1);
    record(SPEC, "delivery-whatsapp", { receiptTotal, whatsappText: text.slice(0, 300), pushes: sink.received.length });
  } finally {
    await sink.close();
  }
});

test("J5 language switch to Arabic gives a right to left page with the Arabic name and menu", async ({ page, request }) => {
  test.slow();
  const { cafe, sink } = await createLiveCafe(request, { name: `Switch Cafe ${uid()}` });
  try {
    await openGuest(page, cafe.slug);
    const switcher = page.locator("a#lang");
    await expect(switcher).toBeVisible();
    await switcher.click();
    await waitReady(page);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("html")).toHaveAttribute("lang", "ar");
    // two-line hero (site-profile-top.ts heroName): the heading name keeps the space the raw text drops
    await expect(page.locator(".site-hero-name")).toHaveAccessibleName(cafe.nameAr);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1), "no sideways scroll in Arabic").toBe(false);
    await shot(page, SPEC, "08-arabic-home");
    await tab(page, 1).click();
    await expect(page.locator('.product[aria-label^="فلات وايت"]').first()).toBeVisible({ timeout: 15_000 });
    await shot(page, SPEC, "09-arabic-menu");
    // and back to English through the same switch
    await tab(page, 0).click();
    await page.locator("a#lang").click();
    await waitReady(page);
    // the English page carries no dir attribute (left to right is the default), so the direction the page lays out in is read
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).direction)).toBe("ltr");
  } finally {
    await sink.close();
  }
});

test("J5 an unknown table number is refused by the server with a clear reason, a known one is accepted", async ({ request }) => {
  const { cafe, sink } = await createLiveCafe(request, { name: `Table Cafe ${uid()}`, menu: 3 });
  try {
    const body = (table: string) => ({ idempotencyKey: crypto.randomUUID(), mode: "dine_in", tableNumber: table, customerName: "Ali", items: [{ name: "Espresso", quantity: 1 }] });
    const bad = await request.post(`${WORKER}/api/pager/${cafe.slug}`, { data: body("99") });
    const good = await request.post(`${WORKER}/api/pager/${cafe.slug}`, { data: body("3") });
    record(SPEC, "table-range", { tableCount: 8, outOfRange: bad.status(), inRange: good.status(), badBody: (await bad.text()).slice(0, 120) });
    expect(bad.status()).toBeGreaterThanOrEqual(400);
    expect(bad.status()).toBeLessThan(500);
    expect(await bad.text()).toMatch(/table/i);
    expect(good.status()).toBe(202);
    await waitForPushes(sink, 1);
  } finally {
    await sink.close();
  }
});

test("J5 Wi-Fi tile opens the network sheet with its name and a QR", async ({ page, request }) => {
  test.slow();
  const { cafe, sink } = await createLiveCafe(request, { name: `Wifi Cafe ${uid()}`, menu: 3 });
  try {
    await openGuest(page, cafe.slug);
    await page.locator("#wifi-qa").click();
    const sheet = page.locator("#wifi-sheet");
    await expect(sheet).toBeVisible({ timeout: 10_000 });
    await expect(sheet).toContainText("Cafe-Guest");
    // The front of the card asks for the guest's details; Get Wi-Fi flips it to the QR and the network details, and the
    // QR is drawn at the flip (windows.js showDetails), so it is looked for on the back.
    const inputs = sheet.locator("#wifi-fields input");
    for (let index = 0; index < await inputs.count(); index += 1) {
      const input = inputs.nth(index);
      const type = await input.getAttribute("type");
      const decimal = (await input.getAttribute("inputmode")) === "decimal";
      await input.fill(type === "tel" ? "01012345678" : type === "email" ? "guest@example.test" : type === "url" ? "@guest_e2e" : decimal ? "3" : "Guest");
    }
    await sheet.getByRole("button", { name: "Get Wi-Fi" }).click();
    const qr = sheet.locator("#wifi-qr");
    await expect(qr).toBeVisible({ timeout: 10_000 });
    await expect(qr.locator("svg, canvas, img").first()).toBeVisible({ timeout: 10_000 });
    await shot(page, SPEC, "10-wifi-sheet");
  } finally {
    await sink.close();
  }
});

test("J5 the open or closed line follows the clock: closed at 4 in the morning in Cairo, open at noon", async ({ page, request }) => {
  test.slow();
  const { cafe, sink } = await createLiveCafe(request, { name: `Clock Cafe ${uid()}`, menu: 3 });
  try {
    await page.clock.install({ time: new Date("2026-12-14T02:00:00Z") });
    await openGuest(page, cafe.slug);
    const closed = (await page.locator(".site-hero").innerText()).toLowerCase();
    await shot(page, SPEC, "11-closed-4am");
    await page.clock.setFixedTime(new Date("2026-12-14T10:00:00Z"));
    await page.reload();
    await waitReady(page);
    const open = (await page.locator(".site-hero").innerText()).toLowerCase();
    await shot(page, SPEC, "12-open-noon");
    record(SPEC, "open-closed", { closedAt4am: closed.split("\n").slice(-2).join(" | "), openAtNoon: open.split("\n").slice(-2).join(" | ") });
    expect(closed).toMatch(/closed|opens/);
    expect(open).toMatch(/open/);
    expect(open).not.toMatch(/closed/);
  } finally {
    await sink.close();
  }
});

test("J5 ordering together opens its window with the send and scan choices", async ({ page, request }) => {
  test.slow();
  const { cafe, sink } = await createLiveCafe(request, { name: `Group Cafe ${uid()}`, menu: 4 });
  try {
    await openGuest(page, cafe.slug);
    await addItem(page, "Espresso", 1);
    await tab(page, 2).click();
    const group = page.locator(".cart-group");
    await expect(group).toBeVisible({ timeout: 10_000 });
    await group.click();
    const dialog = page.locator("dialog[open]").last();
    await expect(dialog).toContainText("Ordering together", { timeout: 10_000 });
    await expect(dialog).toContainText("Send my items to one phone");
    await expect(dialog).toContainText("Scan a friend's code");
    await shot(page, SPEC, "13-ordering-together");
    const layout = await topLayout(page).catch(() => null);
    record(SPEC, "ordering-together", { dialogOpened: true, topLayoutOk: Boolean(layout) });
  } finally {
    await sink.close();
  }
});

test.fixme("J5 group cart across two browsers: a friend's items reach one phone", async () => {
  // The friend's items travel as a QR code that the other phone scans with its camera (group-cart.js). Headless browsers have no camera,
  // so the hand-over cannot be driven locally. The window itself is checked in the test above.
});

test("J5 loyalty card view: a guest with a stamp sees 'You have 1 of 5 stamps' under the phone number at checkout", async ({ page, request }) => {
  test.slow();
  const { cafe, sink } = await createLiveCafe(request, { name: `Card Cafe ${uid()}` });
  try {
    const staff = await createStaff(request, cafe);
    await setLoyalty(request, cafe, { stampsNeeded: 5, cooldownMinutes: 0, cashierDailyCap: 50, undoMinutes: 10 });
    // stamps on is written into the page at publish, so the page is published again after the Loyalty screen change
    await republish(request, cafe);
    const lock = await lockCounterPhone(request, cafe, "Card counter");
    const counter = counterApi(request, cafe, lock.token);
    expect((await counter.post("/sign-in", { cashierId: staff.cashierId, pin: staff.cashierPin })).status).toBeLessThan(300);
    const phone = `0115${String(Math.floor(Math.random() * 9_000_000) + 1_000_000)}`;
    expect((await counter.post("/stamp", { phone, idempotencyKey: uid("stamp") })).status).toBeLessThan(300);
    const link = await ownerApi(request, cafe).post<{ token: string }>("/loyalty/card-link", { phone });
    expect(link.status, link.text).toBe(201);
    // the card token is what the guest's phone keeps after an order; plant it as the order would
    await page.addInitScript(([slug, token]) => { try { localStorage.setItem(`nextap:card:${slug}`, token!); } catch { /* storage is optional */ } }, [cafe.slug, link.json.token] as const);
    await openGuest(page, cafe.slug);
    await addItem(page, "Flat white");
    await tab(page, 2).click();
    const count = page.locator("[data-stamps]");
    await expect(count, "checkout shows the stamp count kept for this guest").toContainText("You have 1 of 5 stamps", { timeout: 20_000 });
    await expect(count).toBeVisible();
    await shot(page, SPEC, "14-loyalty-count-at-checkout");
    record(SPEC, "loyalty-card-view", { text: (await count.innerText()).trim() });
  } finally {
    await sink.close();
  }
});
