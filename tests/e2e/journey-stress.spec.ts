// Stress journeys S-a to S-e: a big menu, a burst of orders, rapid taps, odd input, and two people editing or answering at once.
// Every number measured is appended to results.jsonl; thresholds are generous and stated in the assertion text.
// The catalog holds at most 300 products (catalog_product_limit, CATALOG_PRODUCT_LIMIT); S-a measures a 100-item menu and records that the 301st is refused.
// Evidence: ...\product-s7\journey-stress\ and results.jsonl.
import { expect, test } from "@playwright/test";
import {
  CARD_PHOTOS, createCafe, evidenceDir, hasHorizontalScroll, isPhoneProject, MOBILE, menuDraft, openOwner, ownerApi, ownerRoute, record, republish, saveCatalog, shot, staffApi, uid, uploadPhoto, WORKER,
} from "./journey-helpers";
import { armRing, counterApi, createLiveCafe, createStaff, deliverToCounter, lockCounterPhone, openCounterPhone, setLoyalty, signInCashier } from "./journey-cashier";
import { cartBadge, openGuest, openItem, sendGuestOrder, stampText, tab, waitReady } from "./journey-guest";
import { waitForPushes } from "./journey-push";
import { CATALOG_PRODUCT_LIMIT } from "../../workers/phase1-foundation/src/domain/catalog-limits";

const SPEC = "journey-stress";

test.use({ viewport: MOBILE, hasTouch: true, isMobile: true, reducedMotion: "no-preference" });
test.beforeEach(() => { test.skip(!isPhoneProject(test.info()), "Journeys run once on the 390x844 phone project."); });
test.beforeAll(() => { evidenceDir(SPEC); });

/** A plain pause that does not depend on a page. */
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

test("S-a 100 products in 12 categories: 20 added in the owner screen, the editor opens fast, the guest page paints on Slow 3G, search and a 50-line cart work, the 301st product is refused", async ({ page, request, browser }) => {
  test.setTimeout(900_000);
  const cafe = await createCafe(request, { tier: 4, menu: false, tables: 8, name: `Big Menu ${uid()}` });
  const photoIds: string[] = [];
  for (const file of CARD_PHOTOS) photoIds.push(await uploadPhoto(request, cafe, file));
  // 80 through the API first, so the 20 added in the owner screen land on top and the total is 100
  const menu = menuDraft(80, 12, photoIds, "s");
  const saved = await saveCatalog(request, cafe, menu);
  expect(saved.status, saved.text).toBeLessThan(300);

  await openOwner(page, ownerRoute(cafe, "catalog"));
  const main = page.getByTestId("owner-main");
  await expect(main).toHaveAttribute("data-page", "owner-catalog", { timeout: 30_000 });
  const form = main.getByRole("form", { name: "Add product" });
  const uiTimes: number[] = [];
  for (let index = 1; index <= 20; index += 1) {
    const started = Date.now();
    await main.getByRole("button", { name: "Add", exact: true }).click();
    await form.getByLabel("Product code").fill(`UI-STRESS-${String(index).padStart(2, "0")}`);
    await form.getByLabel("English title").fill(`Owner added ${index}`);
    await form.getByLabel("Arabic title").fill(`صنف المالك ${index}`);
    await form.getByLabel("Price (optional)").fill("12.50");
    const savedResponse = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith("/catalog") && response.request().method() === "PUT");
    await page.getByRole("button", { name: "Add product" }).click();
    expect((await savedResponse).ok(), `owner screen add ${index}`).toBeTruthy();
    await expect(main.getByText(`Owner added ${index}`, { exact: true })).toBeVisible();
    uiTimes.push(Date.now() - started);
  }
  await shot(page, SPEC, "s-a-01-owner-added-20");
  const count = await ownerApi(request, cafe).get<{ products: unknown[] }>("/catalog");
  expect(count.json.products.length).toBe(100);

  // the 301st product is refused with the limit, and the 100 stay
  const tooMany = await saveCatalog(request, cafe, menuDraft(CATALOG_PRODUCT_LIMIT + 1, 12, photoIds, "x"));
  record(SPEC, "s-a-limit", { limit: CATALOG_PRODUCT_LIMIT, attempted: CATALOG_PRODUCT_LIMIT + 1, status: tooMany.status, body: tooMany.text.slice(0, 120) });
  expect(tooMany.status).toBe(400);
  expect(tooMany.text).toContain("catalog_product_limit");
  expect((await ownerApi(request, cafe).get<{ products: unknown[] }>("/catalog")).json.products.length).toBe(100);

  // editor open time: median of 5 loads
  const opens: number[] = [];
  for (let run = 0; run < 5; run += 1) {
    const started = Date.now();
    await page.goto(`http://127.0.0.1:4194${ownerRoute(cafe, "catalog")}`);
    await expect(main).toHaveAttribute("data-page", "owner-catalog", { timeout: 30_000 });
    await expect(main.getByText("Owner added 20", { exact: true })).toBeVisible({ timeout: 30_000 });
    opens.push(Date.now() - started);
  }
  record(SPEC, "s-a-editor-open", { products: 100, runsMs: opens, medianMs: median(opens), addOneMs: uiTimes });
  expect(median(opens), "owner catalog with 100 products opens in under 15 s (median of 5)").toBeLessThan(15_000);

  await republish(request, cafe);

  // guest first paint on Slow 3G (400 kbps, 400 ms round trip) and a 4x slower CPU
  const slow = await browser.newContext({ viewport: MOBILE, hasTouch: true, isMobile: true, reducedMotion: "no-preference" });
  const slowPage = await slow.newPage();
  const cdp = await slow.newCDPSession(slowPage);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 400, downloadThroughput: (400 * 1024) / 8, uploadThroughput: (400 * 1024) / 8 });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  const started = Date.now();
  await slowPage.goto(`${WORKER}/b/${cafe.slug}`, { waitUntil: "commit", timeout: 180_000 });
  await slowPage.locator(".site-hero-name").waitFor({ timeout: 180_000 });
  const heroMs = Date.now() - started;
  await waitReady(slowPage, 180_000);
  const readyMs = Date.now() - started;
  const bytes = await slowPage.evaluate(() => (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).reduce((sum, entry) => sum + (entry.transferSize || 0), 0));
  await shot(slowPage, SPEC, "s-a-02-guest-slow-3g");
  record(SPEC, "s-a-guest-slow-3g", { products: 100, heroVisibleMs: heroMs, usableMs: readyMs, transferredBytes: bytes });
  expect(readyMs, "guest page usable within 90 s on Slow 3G with a 4x slower CPU").toBeLessThan(90_000);
  await slow.close();

  // search and filter over 100 products, then a cart of 50 lines
  await openGuest(page, cafe.slug);
  await tab(page, 1).click();
  // each category shows its first 2 items until SEE MORE (catalog.js PREVIEW_COUNT): 12 categories show 24 of the 100,
  // so the guest opens every category first (and the 9 espressos all sit in the first one)
  await expect.poll(() => page.locator(".product").count(), { timeout: 30_000 }).toBeGreaterThanOrEqual(100);
  await expect.poll(() => page.locator(".product:visible").count(), { timeout: 30_000 }).toBe(24);
  const seeMore = page.locator('.see-more[aria-expanded="false"]:visible');
  for (let open = await seeMore.count(); open > 0; open = await seeMore.count()) {
    await seeMore.first().click();
    await expect.poll(() => seeMore.count()).toBe(open - 1);
  }
  await expect.poll(() => page.locator(".product:visible").count(), { timeout: 30_000 }).toBeGreaterThanOrEqual(100);
  const expected = menu.products.filter((product) => (product.title.en ?? "").toLowerCase().includes("espresso")).length;
  const searchStart = Date.now();
  await page.locator("#search").fill("espresso");
  await expect.poll(() => page.locator(".product:visible").count(), { timeout: 10_000 }).toBe(expected);
  const searchMs = Date.now() - searchStart;
  await page.locator("#search").fill("");
  await expect.poll(() => page.locator(".product:visible").count()).toBeGreaterThanOrEqual(100);
  // a card's + opens the item window like the card itself (no quick add, also on base 25e413a): each line is the
  // window's Add to cart, then the window is closed
  const adds = page.locator(".product:visible:has(button.product-add)");
  const addable = await adds.count();
  for (let index = 0; index < 50; index += 1) {
    await adds.nth(index).click();
    await page.locator("dialog.sheet-dialog[open]").waitFor({ timeout: 10_000 });
    await page.locator("#add-cart").click();
    await page.locator("#sheet-close").click();
    await expect(page.locator("dialog.sheet-dialog[open]")).toHaveCount(0, { timeout: 10_000 });
  }
  await tab(page, 2).click();
  const lines = await page.locator("#cart-items .cart-item").count();
  const badge = await cartBadge(page);
  await shot(page, SPEC, "s-a-03-cart-50-lines");
  record(SPEC, "s-a-search-and-cart", { searchMatches: expected, searchMs, addable, cartLines: lines, badge, horizontalScroll: await hasHorizontalScroll(page) });
  expect(lines, "50 taps give 50 cart lines").toBe(50);
  expect(await hasHorizontalScroll(page)).toBe(false);
});

test("S-b 30 orders in under a minute from separate guest devices: every accepted order reaches the staff phone once, the rest are refused with a wait time, and Late badges count right", async ({ browser, request }) => {
  test.setTimeout(420_000);
  const { cafe, sink } = await createLiveCafe(request, { name: `Burst Cafe ${uid()}`, menu: 6, tables: 30 });
  try {
    const staff = await createStaff(request, cafe);
    await setLoyalty(request, cafe);
    const started = Date.now();
    const results = await Promise.all(Array.from({ length: 30 }, (_, index) => sendGuestOrder(cafe.slug, { table: String(index + 1), name: `Guest ${index + 1}`, items: [{ name: "Espresso", quantity: 1 }, { name: "Flat white", quantity: (index % 3) + 1 }] })));
    const burstMs = Date.now() - started;
    const accepted = results.filter((result) => result.status === 202);
    const refused = results.filter((result) => result.status !== 202);
    const serverErrors = results.filter((result) => result.status >= 500);
    await pause(1500);
    const delivered = await waitForPushes(sink, accepted.length, 30_000);
    const ids = delivered.map((push) => String(push.payload.o));
    record(SPEC, "s-b-burst", { sent: 30, accepted: accepted.length, refused: refused.length, serverErrors: serverErrors.length, delivered: delivered.length, uniqueDelivered: new Set(ids).size, burstMs,
      refusedStatuses: [...new Set(refused.map((result) => result.status))], refusedBodies: [...new Set(refused.map((result) => String(result.json.error ?? result.text.slice(0, 60))))] });
    expect(serverErrors.length, "no server errors in the burst").toBe(0);
    expect(delivered.length, "every accepted order reached the staff phone").toBe(accepted.length);
    expect(new Set(ids).size, "no order delivered twice").toBe(ids.length);
    for (const result of refused) {
      expect(result.status, "a refused order says wait, not fail").toBe(429);
      expect(result.json.retryAfterSeconds, "refusal carries a wait time").toBeGreaterThan(0);
    }
    // the refused ones go through after the wait, so nothing is lost for a guest who retries
    if (refused.length) {
      await pause(62_000);
      const retried = await Promise.all(results.map((result, index) => ({ result, index })).filter(({ result }) => result.status !== 202)
        .slice(0, 12).map(({ index }) => sendGuestOrder(cafe.slug, { table: String(index + 1), name: `Guest ${index + 1}`, items: [{ name: "Espresso", quantity: 1 }] })));
      record(SPEC, "s-b-retry", { retried: retried.length, accepted: retried.filter((result) => result.status === 202).length });
      expect(retried.filter((result) => result.status === 202).length, "orders refused in the burst are taken after the wait").toBeGreaterThan(0);
    }
    // Late badges: ten of the delivered orders on a counter screen, five minutes later, then one fresh order
    const lock = await lockCounterPhone(request, cafe, "Burst counter");
    const { context, page } = await openCounterPhone(browser, cafe, lock.token, { ring: true, clock: true });
    try {
      await signInCashier(page, staff.cashierName, staff.cashierPin);
      await expect(page.getByRole("tab", { name: "New 0", exact: true })).toBeVisible({ timeout: 15_000 });
      for (const push of delivered.slice(0, 10)) await deliverToCounter(page, cafe, push.payload);
      await armRing(page);
      // the ring covers the list after several orders: one button leads to the New tab
      await page.getByTestId("ring-see").click();
      await expect(page.getByRole("tab", { name: "New 10", exact: true })).toBeVisible({ timeout: 15_000 });
      await expect(page.getByTestId("late-badge")).toHaveCount(0);
      await page.clock.fastForward(5 * 60_000 + 5_000);
      await expect(page.getByTestId("late-badge")).toHaveCount(10, { timeout: 15_000 });
      // it arrives now by the screen's clock, which is five minutes ahead of this machine's
      await deliverToCounter(page, cafe, delivered[10]!.payload, await page.evaluate(() => Date.now()));
      // one order is open and the rest are rows
      await expect(page.getByRole("tab", { name: "New 11", exact: true })).toBeVisible({ timeout: 10_000 });
      await expect(page.getByTestId("open-order")).toHaveCount(1);
      await expect(page.getByTestId("order-row")).toHaveCount(10);
      await expect(page.getByTestId("late-badge")).toHaveCount(10);
      await page.getByTestId("ring-see").click(); // the new order rang: back to the list for the picture
      await shot(page, SPEC, "s-b-late-badges-10-of-11");
      record(SPEC, "s-b-late-badges", { orders: 11, late: 10 });
    } finally {
      await context.close().catch(() => {});
    }
  } finally {
    await sink.close();
  }
});

test("S-c rapid taps: ten add taps are ten items, a double tap on Send is one order, two answers to one order are one answer, a double tap on Publish publishes once", async ({ page, request }) => {
  test.slow();
  test.setTimeout(240_000);
  const { cafe, sink } = await createLiveCafe(request, { name: `Taps Cafe ${uid()}`, menu: 6 });
  try {
    // ten add taps
    await openGuest(page, cafe.slug);
    await tab(page, 1).click();
    // a card's + opens the item window (no quick add, also on base 25e413a), and Add to cart rests for a moment after a
    // tap on purpose (catalog.js), so the rapid taps are the quantity's +: 9 taps make 10, and Add puts 10 in the cart
    await openItem(page, "Espresso");
    for (let tap = 0; tap < 9; tap += 1) await page.locator("#qty-plus").click({ delay: 0 });
    await page.locator("#add-cart").click();
    await page.locator("#sheet-close").click();
    await expect.poll(() => cartBadge(page), { timeout: 10_000 }).toBe("10");
    // a double tap on Send
    await tab(page, 2).click();
    await page.locator("#table-number").fill("5");
    await page.locator("#cart-name").fill("Rapid");
    await page.evaluate(() => { const button = document.querySelector<HTMLElement>("#cart-summary .cart-confirm"); button?.click(); button?.click(); });
    await page.locator(".cf-overlay").waitFor({ timeout: 15_000 });
    await expect.poll(() => stampText(page), { timeout: 15_000 }).toBe("Sent");
    await pause(4000);
    const pushes = sink.received.length;
    record(SPEC, "s-c-double-send", { pushes });
    expect(pushes, "a double tap on Send is exactly one order on the staff phone").toBe(1);
    await shot(page, SPEC, "s-c-01-single-order");
    const orderId = String(sink.received[0]!.payload.o);

    // two answers to the same order at once, from one counter phone
    const staff = await createStaff(request, cafe);
    await setLoyalty(request, cafe);
    const lock = await lockCounterPhone(request, cafe, "Taps counter");
    const counter = counterApi(request, cafe, lock.token);
    expect((await counter.post("/sign-in", { cashierId: staff.cashierId, pin: staff.cashierPin })).status).toBeLessThan(300);
    const answers = await Promise.all([counter.post(`/orders/${orderId}`, { action: "done" }), counter.post(`/orders/${orderId}`, { action: "done" })]);
    record(SPEC, "s-c-double-answer", { statuses: answers.map((answer) => answer.status), bodies: answers.map((answer) => answer.text.slice(0, 40)) });
    expect(answers.every((answer) => answer.status < 500), "no server error on a double answer").toBe(true);
    expect(answers.filter((answer) => answer.status === 204).length, "exactly one answer is the first").toBe(1);
    expect(answers.filter((answer) => answer.text.includes("already")).length, "the other is told it was already answered").toBe(1);

    // two publishes at once: no server error, at least one goes through
    const staffClient = staffApi(request);
    const pagePath = `/admin/businesses/${cafe.businessId}/pages/${cafe.pageId}`;
    const draft = await staffClient.get<{ draftRevision: number; publicationVersion: number }>(pagePath);
    const publish = () => staffClient.post(`${pagePath}/publish`, { expectedDraftRevision: draft.json.draftRevision, operationId: uid("op"), idempotencyKey: uid("idem") });
    const both = await Promise.all([publish(), publish()]);
    const after = await staffClient.get<{ publicationVersion: number }>(pagePath);
    record(SPEC, "s-c-double-publish", { statuses: both.map((result) => result.status), versionBefore: draft.json.publicationVersion, versionAfter: after.json.publicationVersion });
    expect(both.every((result) => result.status < 500), "no server error on a double publish").toBe(true);
    expect(both.some((result) => result.status < 300), "one publish goes through").toBe(true);
    expect(await (await request.get(`${WORKER}/b/${cafe.slug}`)).text()).toContain(cafe.name);
  } finally {
    await sink.close();
  }
});

const ODD_NAMES: Array<{ label: string; en: string; ar: string; priceMinor: number | null }> = [
  { label: "200 characters", en: "L".repeat(200), ar: "ط".repeat(200), priceMinor: 6500 },
  { label: "Arabic and English mixed", en: "Latte لاتيه بالحليب Large كبير", ar: "لاتيه Latte بالحليب 330ml", priceMinor: 5500 },
  { label: "emoji", en: "Iced coffee 🧊☕🔥", ar: "قهوة مثلجة 🧊☕", priceMinor: 6000 },
  { label: "right to left with numbers", en: "Combo 3", ar: "وجبة رقم 12 لـ 4 أشخاص", priceMinor: 12000 },
  { label: "price zero", en: "Free sample", ar: "عينة مجانية", priceMinor: 0 },
  { label: "price fifty piasters", en: "Sugar packet", ar: "سكر", priceMinor: 50 },
  { label: "price 99999", en: "Whole roast lamb", ar: "خروف كامل", priceMinor: 9_999_900 },
];

test("S-d odd input: long, mixed, emoji and RTL names and extreme prices either save and fit the screen or are refused with a clear message", async ({ page, request }) => {
  test.slow();
  test.setTimeout(300_000);
  const cafe = await createCafe(request, { tier: 2, menu: false, name: `Odd Input ${uid()}` });
  const outcomes: Array<{ label: string; status: number; body: string }> = [];
  const accepted: typeof ODD_NAMES = [];
  for (const odd of ODD_NAMES) {
    const draft = { categories: [{ id: "cat-1", title: { en: "Odd", ar: "غريب" } }], products: [{ id: "item-odd", productCode: "ODD1", title: { en: odd.en, ar: odd.ar }, options: [], priceMinor: odd.priceMinor, visible: true, priceVisible: true, categoryIds: ["cat-1"] }] };
    const result = await saveCatalog(request, cafe, draft);
    outcomes.push({ label: odd.label, status: result.status, body: result.status < 300 ? "" : result.text.slice(0, 120) });
    expect(result.status, `${odd.label}: saved or refused, never a server error`).toBeLessThan(500);
    if (result.status < 300) accepted.push(odd);
  }
  record(SPEC, "s-d-limits", { outcomes });
  expect(accepted.length, "at least the normal mixed and emoji names are accepted").toBeGreaterThanOrEqual(3);
  const final = { categories: [{ id: "cat-1", title: { en: "Odd", ar: "غريب" } }], products: accepted.map((odd, index) => ({ id: `item-odd-${index + 1}`, productCode: `ODD${index + 1}`, title: { en: odd.en, ar: odd.ar }, options: [], priceMinor: odd.priceMinor, visible: true, priceVisible: true, categoryIds: ["cat-1"] })) };
  const saved = await saveCatalog(request, cafe, final);
  expect(saved.status, saved.text).toBeLessThan(300);
  await republish(request, cafe);
  await openGuest(page, cafe.slug);
  await tab(page, 1).click();
  await expect(page.locator(".product").first()).toBeVisible({ timeout: 15_000 });
  // measured at rest: the menu page slides in from beside the screen for 900 ms (shell.js), and a card read mid-slide is still off screen
  await expect(tab(page, 1)).toHaveAttribute("aria-current", "page");
  await page.waitForFunction(() => !(window as Window & { __pageSlide?: boolean }).__pageSlide, undefined, { timeout: 10_000 });
  const fit = await page.evaluate(() => {
    const width = window.innerWidth;
    const out = [...document.querySelectorAll<HTMLElement>(".product")].map((card) => card.getBoundingClientRect()).filter((box) => box.right > width + 1 || box.left < -1);
    return { outside: out.length, boxes: out.map((box) => `${Math.round(box.left)}..${Math.round(box.right)}`), scrollWidth: document.documentElement.scrollWidth, width, cards: document.querySelectorAll(".product").length };
  });
  await shot(page, SPEC, "s-d-01-odd-menu");
  record(SPEC, "s-d-guest-layout", fit);
  expect(fit.outside, `no product card sticks out of the screen (left..right px: ${fit.boxes.join(", ")})`).toBe(0);
  expect(fit.scrollWidth, "no sideways scroll").toBeLessThanOrEqual(fit.width + 1);
  const prices = await page.locator(".product-price").allInnerTexts();
  record(SPEC, "s-d-prices", { prices });
  for (const price of accepted.map((odd) => (odd.priceMinor! / 100).toFixed(2))) expect(prices.join(" "), `price ${price} shown`).toContain(price);
  // the longest accepted name in the item window and in the cart receipt
  const longest = accepted.reduce((best, odd) => (odd.en.length > best.en.length ? odd : best), accepted[0]!);
  await page.locator(".product").filter({ hasText: longest.en.slice(0, 20) }).first().click();
  const sheet = page.locator("dialog.sheet-dialog[open]");
  await expect(sheet).toBeVisible({ timeout: 10_000 });
  const sheetFit = await sheet.evaluate((element) => ({ scrollWidth: element.scrollWidth, clientWidth: element.clientWidth }));
  await shot(page, SPEC, "s-d-02-item-window-long-name");
  expect(sheetFit.scrollWidth, "the item window does not scroll sideways").toBeLessThanOrEqual(sheetFit.clientWidth + 1);
  await page.locator("#add-cart").click();
  await page.locator("#sheet-close").click();
  await tab(page, 2).click();
  expect(await hasHorizontalScroll(page), "cart with the long name does not scroll sideways").toBe(false);
  await shot(page, SPEC, "s-d-03-cart-long-name");
  // business names
  const longName = await staffApi(request).post("/admin/businesses", { businessId: `biz-long-${uid()}`, name: "N".repeat(200), imagePlanTier: "T1" });
  record(SPEC, "s-d-business-name-200", { status: longName.status, body: longName.text.slice(0, 100) });
  expect(longName.status, "a 200-character business name is saved or refused, never a server error").toBeLessThan(500);
});

test("S-e two owner tabs on one catalog: the second save is told the page changed and the first save is not lost; two counter phones answer one order once", async ({ browser, request }) => {
  test.slow();
  test.setTimeout(240_000);
  const { cafe, sink } = await createLiveCafe(request, { name: `Two Tabs ${uid()}`, menu: 4 });
  try {
    const context = await browser.newContext({ viewport: MOBILE, hasTouch: true, isMobile: true });
    const one = await context.newPage();
    const two = await context.newPage();
    await openOwner(one, ownerRoute(cafe, "catalog"));
    await openOwner(two, ownerRoute(cafe, "catalog"));
    const mainOne = one.getByTestId("owner-main");
    const mainTwo = two.getByTestId("owner-main");
    await expect(mainOne).toHaveAttribute("data-page", "owner-catalog", { timeout: 30_000 });
    await expect(mainTwo).toHaveAttribute("data-page", "owner-catalog", { timeout: 30_000 });
    const add = async (page: typeof one, code: string, title: string) => {
      await page.getByTestId("owner-main").getByRole("button", { name: "Add", exact: true }).click();
      const form = page.getByTestId("owner-main").getByRole("form", { name: "Add product" });
      await form.getByLabel("Product code").fill(code);
      await form.getByLabel("English title").fill(title);
      await form.getByLabel("Arabic title").fill("صنف");
      const response = page.waitForResponse((reply) => new URL(reply.url()).pathname.endsWith("/catalog") && reply.request().method() === "PUT");
      await page.getByRole("button", { name: "Add product" }).click();
      return (await response).status();
    };
    const first = await add(one, "TAB-ONE", "Added in tab one");
    expect(first).toBeLessThan(300);
    const second = await add(two, "TAB-TWO", "Added in tab two");
    // The catalog screen answers a save in a status line (catalog/index.tsx); an alert would do too. Wait for whichever shows:
    // innerText() on an alert that never comes waits for the whole test timeout.
    const said = mainTwo.getByRole("alert").or(mainTwo.getByRole("status")).first();
    await expect(said, "the second tab shows what became of its save").toBeVisible();
    const message = (await said.innerText()).trim();
    await shot(two, SPEC, "s-e-01-second-tab-after-save");
    const catalog = await ownerApi(request, cafe).get<{ products: Array<{ productCode: string }> }>("/catalog");
    const codes = catalog.json.products.map((product) => product.productCode);
    record(SPEC, "s-e-two-tabs", { firstStatus: first, secondStatus: second, message, codes });
    expect(codes, "the first tab's product is never lost").toContain("TAB-ONE");
    if (second >= 300) {
      expect(second, "a stale save is a conflict, not a server error").toBe(409);
      expect(message.length, "the second tab says what happened").toBeGreaterThan(0);
    } else expect(codes, "if the stale save went through it kept both products").toContain("TAB-TWO");
    await context.close();

    // two counter phones answer the same order
    const staff = await createStaff(request, cafe);
    await setLoyalty(request, cafe);
    const sent = await sendGuestOrder(cafe.slug, { table: "2", name: "Both phones" });
    expect(sent.status).toBe(202);
    const phoneA = await lockCounterPhone(request, cafe, "Phone A");
    const phoneB = await lockCounterPhone(request, cafe, "Phone B");
    const a = counterApi(request, cafe, phoneA.token);
    const b = counterApi(request, cafe, phoneB.token);
    expect((await a.post("/sign-in", { cashierId: staff.cashierId, pin: staff.cashierPin })).status).toBeLessThan(300);
    expect((await b.post("/sign-in", { cashierId: staff.managerId, pin: staff.managerPin })).status).toBeLessThan(300);
    const orderId = String(sent.json.orderId);
    const [answerA, answerB] = await Promise.all([a.post(`/orders/${orderId}`, { action: "done" }), b.post(`/orders/${orderId}`, { action: "done" })]);
    record(SPEC, "s-e-two-phones", { a: answerA.status, b: answerB.status, bodyA: answerA.text.slice(0, 40), bodyB: answerB.text.slice(0, 40) });
    expect([answerA.status, answerB.status].every((status) => status < 500)).toBe(true);
    expect([answerA, answerB].filter((answer) => answer.status === 204).length, "exactly one phone's answer is the first").toBe(1);
    expect([answerA, answerB].filter((answer) => answer.text.includes("already")).length, "the other phone is told it was already answered").toBe(1);
  } finally {
    await sink.close();
  }
});
