// Journey J5: the guest. Browse, search and filter, language switch, item window, quantities, table order -> receipt with the
// order code, delivery order -> WhatsApp handoff (intercepted), Wi-Fi, ordering together, open or closed. Each test makes its
// own café (tier 3) and its own local pager phone, so a guest order really reaches a "staff phone" and the pushed order is
// checked. Evidence: ...\product-s7\journey-j5-guest\ (video for the main order).
import { expect, test } from "@playwright/test";
import { counterApi, createLiveCafe, createStaff, lockCounterPhone, setLoyalty } from "./journey-cashier";
import { evidenceDir, isPhoneProject, MOBILE, ownerApi, record, republish, saveVideo, shot, uid, WORKER } from "./journey-helpers";
import { addItem, cartBadge, itemCard, openGuest, sendTableOrder, stampText, tab, topLayout, waitReady } from "./journey-guest";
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

    // browse: search and category pills with 12 items in 4 categories. All shows a few items and a band for each category.
    await tab(page, 1).click();
    const found = page.locator("#search-suggest .sg", { has: page.locator("[data-md-trigger]") });
    await expect.poll(() => page.locator("#sections .door").count(), { timeout: 15_000 }).toBe(4);
    await page.locator("#search-open").click();
    // the search forgives one typo (owner, Dec 11), so "flat" also finds "Iced caramel latte" (flat -> lat-te); the
    // whole name finds only Flat white
    await page.locator("#search").fill("flat white");
    await expect.poll(() => found.count()).toBe(1);
    await expect(found.first()).toContainText("Flat white");
    await shot(page, SPEC, "02-search-flat");
    // a tap on it opens its window over the search; closing the window leaves the search as it was
    await found.first().click();
    await expect(page.locator("#item-sheet[open] #sheet-name")).toHaveText("Flat white");
    await page.locator("#sheet-close").click();
    await expect(page.locator("#item-sheet[open]")).toHaveCount(0);
    await expect(page.locator("#search-layer[open]")).toHaveCount(1);
    await page.locator("#search").fill("zzzz-no-such-item");
    await expect.poll(() => found.count()).toBe(0);
    await expect(page.locator(".search-none")).toBeVisible();
    await page.locator("#search-close").click();
    await expect(page.locator("#search-layer[open]")).toHaveCount(0);
    const chip = page.locator("#chips button").filter({ hasText: "Bakery" }).first();
    await chip.click();
    // a chosen category shows all its items (Bakery has 3), and once it has turned in it is the only page there
    await expect(page.locator("#sections > .section")).toHaveCount(1);
    await expect.poll(() => page.locator("#sections .product").count()).toBe(3);
    await shot(page, SPEC, "03-filter-bakery");
    // the ring around the + is the button too: whatever stands under a finger there, it is never the card, which opens the
    // window (polled: the page may still be gliding)
    const under = () => page.locator("#sections .product-add").first().evaluate((add) => {
      add.closest(".stage")!.scrollLeft = 0;   // the test's own tap on a half-hidden chip can pull the pages sideways; a finger cannot
      const box = add.getBoundingClientRect(), reach = (box.width / 48) * 31;
      return [180, 225, 270].map((deg) => (deg * Math.PI) / 180).map((a) => document.elementFromPoint(box.x + box.width / 2 + Math.cos(a) * reach, box.y + box.height / 2 + Math.sin(a) * reach)?.className);
    });
    await expect.poll(under).toEqual(["product-add", "product-add", "product-add"]);

    // a category's own filter opens in place under its name, sorts only that category, and one tap clears it
    const pageItems = async () => page.locator("#sections .product").count();
    const pagePrices = async () => (await page.locator("#sections .product .product-price span:not(.cur)").allInnerTexts()).map(money);
    const sift = page.locator("#sections > .section:not(.is-leaving) .sift");
    const sortRows = page.locator("#sections .sift-box [role=radio]");
    await sift.locator(".sift-btn").click();
    await expect(sortRows.first()).toHaveAttribute("aria-checked", "true");
    await sortRows.nth(1).click();
    await expect(sift.locator("p")).toContainText("Lowest price");
    expect(await pagePrices()).toEqual([...(await pagePrices())].sort((a, b) => a - b));
    expect(await pageItems()).toBe(3);
    await shot(page, SPEC, "03b-filtered-bakery");
    await sift.locator(".text-link").click();
    await expect(sift.locator(".text-link")).toBeHidden();
    // on All it goes over the whole menu, every item in order
    await page.locator("#chips button").first().click();
    await expect(page.locator("#sections > .section")).toHaveCount(1);
    await sift.locator(".sift-btn").click();
    await sortRows.nth(2).click();
    await expect.poll(pageItems).toBe(12);
    expect(await pagePrices()).toEqual([...(await pagePrices())].sort((a, b) => b - a));
    await expect(page.locator("#sections .door:visible")).toHaveCount(0);
    await sift.locator(".text-link").click();
    await expect(page.locator("#sections .door:visible")).toHaveCount(4);

    // item window, quantities, cart badge
    await addItem(page, "Flat white", 2);
    await addItem(page, "Butter croissant", 1, "Warm, please");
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
    const order = pushes[0]!.payload as { table?: string; name?: string; items?: Array<{ n: string; q: number; o?: string[]; x?: string }>; pr?: { t: number }; note?: string };
    expect(order.items?.find((item) => item.n === "Butter croissant")).toMatchObject({ q: 1, o: ["Note: Warm, please"] });
    expect(order.items?.some((item) => item.x)).toBe(false);
    expect(order.table).toBe("5");
    expect(order.name).toBe("Mona");
    expect(order.items?.map((item) => `${item.q} x ${item.n}`).sort()).toEqual(["1 x Butter croissant", "2 x Flat white"]);
    expect(order.note).toBe("No sugar please");
    expect(order.pr?.t, "the pushed total in minor units equals the receipt total").toBe(Math.round(total * 100));

    // the order arrived, so its receipt has no order code: that is a small one on the waiting order's card
    await expect(page.locator("[data-cf-code]")).toHaveCount(0);
    // a tap while the receipt is still printing only skips the film (609b406a): tap once its layers are gone
    await expect(page.locator(".cf-overlay :is(.cf-shell, .cf-gap, .cf-face, .cf-deck, .cf-air)")).toHaveCount(0);
    await page.locator(".cf-overlay .cf-done").click();
    await page.locator('#cart-orders .oc-fours [data-sent="code"]').click();
    await expect(page.locator("dialog[open] canvas, dialog[open] svg, dialog[open] img").first()).toBeVisible({ timeout: 10_000 });
    await shot(page, SPEC, "06-order-code");
    record(SPEC, "table-order", { receiptTotal: total, pushedTotalMinor: order.pr?.t, pushesReceived: pushes.length, lines: order.items?.length });
    await saveVideo(page, SPEC, "j5-guest-table-order");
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
    await expect(await itemCard(page, "فلات وايت")).toBeVisible({ timeout: 15_000 });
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
    await expect(dialog).toContainText("Share cart with friends", { timeout: 10_000 });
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
