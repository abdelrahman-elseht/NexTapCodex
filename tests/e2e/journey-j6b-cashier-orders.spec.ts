// Journey J6b: the cashier answering orders on the Orders page: one order open and the next in its place, Undo, the send
// after five seconds or at once (next answer, tab change, hidden page), a send that fails, a new order while a number is
// being typed, a customer who cancelled, and a tier 3 phone without Stamps.
import { expect, test, type Page } from "@playwright/test";
import { armRing, createLiveCafe, createStaff, deliverToCounter, lockCounterPhone, openCounterPhone, ringMessage, setLoyalty, signInCashier } from "./journey-cashier";
import { evidenceDir, isPhoneProject, MOBILE, shot, uid, WORKER, type Cafe } from "./journey-helpers";
import { sendGuestOrder } from "./journey-guest";
import { waitForPushes, type PushOrder, type PushSink } from "./journey-push";

const SPEC = "journey-j6b-cashier-orders";

test.use({ viewport: MOBILE, reducedMotion: "no-preference" });
test.beforeEach(() => { test.skip(!isPhoneProject(test.info()), "Journeys run once on the 390x844 phone project."); });
test.beforeAll(() => { evidenceDir(SPEC); });

/** A café with a signed-in cashier on a counter phone, and a way to send a table order to it. */
async function counter(browser: Parameters<typeof openCounterPhone>[0], request: Parameters<typeof createStaff>[0], options: { tier?: 3 | 4; loyalty?: boolean } = {}) {
  const { cafe, sink } = await createLiveCafe(request, { name: `Orders Cafe ${uid()}`, menu: 4, ...(options.tier ? { tier: options.tier } : {}) });
  const staff = await createStaff(request, cafe);
  if (options.loyalty !== false) await setLoyalty(request, cafe);
  const lock = await lockCounterPhone(request, cafe, "Orders counter");
  const { context, page } = await openCounterPhone(browser, cafe, lock.token, { ring: true });
  await signInCashier(page, staff.cashierName, staff.cashierPin);
  await expect(page.getByTestId("cashier-bottom")).toBeVisible({ timeout: 15_000 });
  /** Every answer the phone really sends, in order. */
  const sent: Array<{ id: string; action: string }> = [];
  page.on("request", (one) => {
    const found = /\/counter\/orders\/([0-9a-f-]{36})$/.exec(new URL(one.url()).pathname);
    const action = found && one.method() === "POST" ? (one.postDataJSON() as { action?: string }).action : undefined;
    if (found && (action === "done" || action === "ignore")) sent.push({ id: found[1]!, action });
  });
  return { cafe, sink, context, page, sent };
}

let pushed = 0;
async function order(page: Page, cafe: Cafe, sink: PushSink, table: string, name: string) {
  // its own request context each time: one phone may not send again at once
  const answer = await sendGuestOrder(cafe.slug, { table, name });
  expect(answer.status, answer.text).toBe(202);
  const orderId = String(answer.json.orderId);
  const push = (await waitForPushes(sink, ++pushed)).map((entry) => entry.payload).find((payload) => payload.o === orderId)!;
  await keepAsWorker(page, cafe, push);
  await deliverToCounter(page, cafe, push);
  return orderId;
}

/** Keeps the order in the phone's order store (IndexedDB nextap-orders), as the service worker does with a push. */
async function keepAsWorker(page: Page, cafe: Cafe, push: PushOrder["payload"]) {
  const link = String((ringMessage(cafe, push) as { url: string }).url);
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
  }), { ...kept, k: kept.id, b: cafe.businessId, p: cafe.pageId });
}

/** Leaves the ringing screen for the Orders page. */
async function seeOrders(page: Page) {
  await armRing(page);
  const see = page.getByTestId("ring-see"), later = page.getByTestId("ring-later");
  await expect(see.or(later)).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(500);
  await (await see.isVisible() ? see : later).click();
  await expect(page.getByRole("alertdialog")).toBeHidden();
}

const open = (page: Page) => page.getByTestId("open-order");
const press = async (page: Page, testId: string) => { await page.waitForTimeout(400); await page.getByTestId(testId).click(); };
const tabNamed = (page: Page, name: string) => page.getByRole("tab", { name, exact: true });

test("J6b one press confirms and opens the next; Undo sends nothing; the next answer, a tab or a hidden page sends at once", async ({ browser, request }) => {
  test.slow();
  pushed = 0;
  const { cafe, sink, context, page, sent } = await counter(browser, request);
  try {
    const ids: string[] = [];
    for (const [index, name] of ["Ana", "Ben", "Cara", "Dan"].entries()) ids.push(await order(page, cafe, sink, String(index + 1), name));
    await seeOrders(page);
    await expect(tabNamed(page, "New 4")).toBeVisible();
    await expect(open(page)).toHaveCount(1);
    await expect(open(page)).toContainText("Table 1 · Ana");

    await press(page, "confirm-order");
    await expect(open(page)).toContainText("Table 2 · Ben");
    await expect(page.getByTestId("undo-bar")).toContainText("Table 1 confirmed");
    await expect(tabNamed(page, "Making 1")).toBeVisible();
    await shot(page, SPEC, "01-confirmed-with-undo");
    expect(sent).toEqual([]);
    await page.getByTestId("undo").click();
    await expect(open(page)).toContainText("Table 1 · Ana");
    await expect(tabNamed(page, "New 4")).toBeVisible();
    await page.waitForTimeout(5_500);
    expect(sent).toEqual([]);

    // the next answer sends the one before it at once
    await press(page, "confirm-order");
    await press(page, "ignore-order");
    await expect.poll(() => sent).toEqual([{ id: ids[0], action: "done" }]);
    // a tab change sends the held one
    await tabNamed(page, "Making 1").click();
    await expect.poll(() => sent.length).toBe(2);
    expect(sent[1]).toEqual({ id: ids[1], action: "ignore" });
    // so does hiding the page
    await tabNamed(page, "New 2").click();
    await press(page, "confirm-order");
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect.poll(() => sent.length).toBe(3);
    await page.evaluate(() => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" }); });
    // and after five seconds by itself
    await press(page, "confirm-order");
    await expect.poll(() => sent.length, { timeout: 12_000 }).toBe(4);
    await expect(tabNamed(page, "New 0")).toBeVisible();
    await expect(tabNamed(page, "Making 3")).toBeVisible();
    expect(new Set(sent.map((one) => one.id)).size).toBe(4);
  } finally {
    await context.close().catch(() => {});
    await sink.close();
  }
});

test("J6b a send that fails puts the order back in New with why, and Try again sends it", async ({ browser, request }) => {
  test.slow();
  pushed = 0;
  const { cafe, sink, context, page, sent } = await counter(browser, request);
  try {
    await order(page, cafe, sink, "5", "Eva");
    await seeOrders(page).catch(() => undefined);
    let down = true;
    await page.route(/\/counter\/orders\/[0-9a-f-]{36}$/, async (route) => (down && route.request().postData()?.includes("\"done\"") ? route.abort() : route.fallback()));
    await press(page, "confirm-order");
    await tabNamed(page, "Making 1").click();
    await expect(tabNamed(page, "New 1")).toBeVisible({ timeout: 10_000 });
    await expect(tabNamed(page, "Making 0")).toBeVisible();
    await expect(page.getByTestId("send-failed")).toContainText("No connection, so the order is not answered yet.");
    await tabNamed(page, "New 1").click();
    await expect(open(page)).toContainText("Table 5 · Eva");
    await shot(page, SPEC, "02-send-failed");
    // a reload forgets the failed send, not the order: it is still unanswered
    await page.reload();
    await expect(tabNamed(page, "New 1")).toBeVisible({ timeout: 15_000 });
    await expect(tabNamed(page, "Making 0")).toBeVisible();
    await expect(page.getByTestId("send-failed")).toHaveCount(0);
    // the reopened app asks for its one tap before it may ring
    await armRing(page);
    await press(page, "confirm-order");
    await tabNamed(page, "Making 1").click();
    await expect(page.getByTestId("send-failed")).toContainText("No connection", { timeout: 10_000 });
    await tabNamed(page, "New 1").click();
    down = false;
    await open(page).getByTestId("try-again").click();
    await expect(tabNamed(page, "Making 1")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("send-failed")).toHaveCount(0);
    expect(sent.length).toBe(3);
  } finally {
    await context.close().catch(() => {});
    await sink.close();
  }
});

test("J6b a new order while a number is being typed joins the list and changes nothing on screen", async ({ browser, request }) => {
  test.slow();
  pushed = 0;
  const { cafe, sink, context, page, sent } = await counter(browser, request);
  try {
    await order(page, cafe, sink, "1", "Ana");
    await seeOrders(page);
    await page.locator("#stamp-guest-phone").fill("01001234567");
    await order(page, cafe, sink, "2", "Ben");
    await seeOrders(page);
    await expect(page.getByTestId("new-came")).toContainText("1 new order came");
    await expect(open(page)).toContainText("Table 1 · Ana");
    await expect(page.locator("#stamp-guest-phone")).toHaveValue("01001234567");
    await expect(tabNamed(page, "New 2")).toBeVisible();
    await shot(page, SPEC, "03-new-order-while-typing");
    // the number stays with its order while another is looked at
    await page.getByTestId("order-row").filter({ hasText: "Ben" }).click();
    await expect(page.locator("#stamp-guest-phone")).toHaveValue("");
    await page.getByTestId("order-row").filter({ hasText: "Ana" }).click();
    await expect(page.locator("#stamp-guest-phone")).toHaveValue("01001234567");
    expect(sent).toEqual([]);
  } finally {
    await context.close().catch(() => {});
    await sink.close();
  }
});

test("J6b an order the customer cancelled is never shown as confirmed", async ({ browser, request }) => {
  test.slow();
  pushed = 0;
  const { cafe, sink, context, page } = await counter(browser, request);
  try {
    const orderId = await order(page, cafe, sink, "3", "Cara");
    await seeOrders(page);
    await expect(open(page)).toContainText("Table 3 · Cara");
    const cancel = await request.post(`${WORKER}/api/pager/${cafe.slug}/cancel`, { data: { orderId } });
    expect(cancel.status(), await cancel.text()).toBe(200);
    await press(page, "confirm-order");
    await tabNamed(page, "Making 1").click();
    await expect(tabNamed(page, "Making 0")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("cashier-notice")).toContainText("The customer cancelled this order.");
    await tabNamed(page, "New 1").click();
    await expect(open(page)).toContainText("The customer cancelled this order");
    await expect(page.getByTestId("confirm-order")).toHaveCount(0);
    await shot(page, SPEC, "04-customer-cancelled");
    await press(page, "close-order");
    await expect(tabNamed(page, "New 0")).toBeVisible();
  } finally {
    await context.close().catch(() => {});
    await sink.close();
  }
});

test("J6b a tier 3 cashier phone confirms orders and has no Stamps", async ({ browser, request }) => {
  test.slow();
  pushed = 0;
  const { cafe, sink, context, page } = await counter(browser, request, { tier: 3, loyalty: false });
  try {
    await order(page, cafe, sink, "4", "Dan");
    await seeOrders(page);
    await expect(page.getByTestId("nav-orders")).toBeVisible();
    await expect(page.getByTestId("nav-more")).toBeVisible();
    await expect(page.getByTestId("nav-stamps")).toHaveCount(0);
    await expect(open(page)).toContainText("Table 4 · Dan");
    await expect(page.locator("#stamp-guest-phone")).toHaveCount(0);
    await shot(page, SPEC, "05-tier-3");
    await press(page, "confirm-order");
    await tabNamed(page, "Making 1").click();
    await expect(page.getByTestId("cashier-ready")).toBeVisible();
    await expect(page.getByTestId("add-loyalty-stamp")).toHaveCount(0);
  } finally {
    await context.close().catch(() => {});
    await sink.close();
  }
});
