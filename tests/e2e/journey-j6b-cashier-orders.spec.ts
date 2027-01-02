// Journey J6b: the cashier answering orders. On the red ringing screen: one order after another, a double press, Undo, a new
// order meanwhile, a send that fails, another phone first, and when the sound stops and comes back. On the Orders page: one
// order open and the next in its place, Undo, the send after five seconds or at once (next answer, tab change, hidden
// page), a send that fails, a new order while a number is being typed, a customer who cancelled, a delivery's address from New
// to Ready, a reload the instant a Confirm is answered, and a tier 2 phone without Stamps.
import { expect, test, type Page } from "@playwright/test";
import { armRing, counterApi, createLiveCafe, createStaff, deliverToCounter, lockCounterPhone, openCounterPhone, ringMessage, setLoyalty, signInCashier } from "./journey-cashier";
import { evidenceDir, isPhoneProject, MOBILE, shot, uid, WORKER, type Cafe } from "./journey-helpers";
import { sendGuestOrder } from "./journey-guest";
import { waitForPushes, type PushOrder, type PushSink } from "./journey-push";

const SPEC = "journey-j6b-cashier-orders";

test.use({ viewport: MOBILE, reducedMotion: "no-preference" });
test.beforeEach(() => { test.skip(!isPhoneProject(test.info()), "Journeys run once on the 390x844 phone project."); });
test.beforeAll(() => { evidenceDir(SPEC); });

/** A café with a signed-in cashier on a counter phone, and a way to send a table order to it. */
async function counter(browser: Parameters<typeof openCounterPhone>[0], request: Parameters<typeof createStaff>[0], options: { tier?: 2 | 3; loyalty?: boolean; clock?: boolean; live?: boolean } = {}) {
  const { cafe, sink } = await createLiveCafe(request, { name: `Orders Cafe ${uid()}`, menu: 4, ...(options.tier ? { tier: options.tier, pro: true } : {}) });
  const staff = await createStaff(request, cafe);
  if (options.loyalty !== false) await setLoyalty(request, cafe);
  const lock = await lockCounterPhone(request, cafe, "Orders counter");
  const { context, page } = await openCounterPhone(browser, cafe, lock.token, { ring: true, clock: options.clock === true, live: options.live !== false });
  // The Worker tells open screens of an answer only for an order that came while one was connected: `live: true` waits for that.
  const joined = options.live !== true ? Promise.resolve() : new Promise<void>((done) => page.on("websocket", (socket) => {
    if (socket.url().includes("/counter/live")) socket.on("framereceived", (frame) => { if (String(frame.payload).includes('"type":"hello"')) done(); });
  }));
  await signInCashier(page, staff.cashierName, staff.cashierPin);
  await expect(page.getByTestId("cashier-bottom")).toBeVisible({ timeout: 15_000 });
  await joined;
  /** Every answer the phone really sends, in order. */
  const sent: Array<{ id: string; action: string }> = [];
  page.on("request", (one) => {
    const found = /\/counter\/orders\/([0-9a-f-]{36})$/.exec(new URL(one.url()).pathname);
    const action = found && one.method() === "POST" ? (one.postDataJSON() as { action?: string }).action : undefined;
    if (found && (action === "done" || action === "ignore")) sent.push({ id: found[1]!, action });
  });
  return { cafe, sink, context, page, sent, token: lock.token };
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

/** What the phone's order store says of one order: its state once the answer is saved there. */
const keptState = (page: Page, id: string) => page.evaluate((key) => new Promise<string | undefined>((done, fail) => {
  const open = indexedDB.open("nextap-orders");
  open.onerror = () => fail(open.error);
  open.onsuccess = () => {
    const read = open.result.transaction("orders").objectStore("orders").get(key);
    read.onsuccess = () => { open.result.close(); done((read.result as { state?: string } | undefined)?.state); };
    read.onerror = () => fail(read.error);
  };
}), id);

/** Leaves the ringing screen for the Orders page. */
async function seeOrders(page: Page) {
  await armRing(page);
  const later = page.getByTestId("ring-later");
  await expect(later).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(500);
  await later.click();
  await expect(page.getByRole("alertdialog")).toBeHidden();
}

/** The red screen's parts. */
const red = (page: Page) => ({ screen: page.getByRole("alertdialog"), box: page.getByTestId("ring-order"), confirm: page.getByTestId("ring-confirm"),
  line: (name: string) => page.getByTestId("ring-line").filter({ hasText: name }) });

const open = (page: Page) => page.getByTestId("open-order");
const press = async (page: Page, testId: string) => { await page.waitForTimeout(400); await page.getByTestId(testId).click(); };
const tabNamed = (page: Page, name: string) => page.getByRole("tab", { name, exact: true });

test("J6b the red screen confirms one order after another, and never one by a double press or a new arrival", async ({ browser, request }) => {
  test.slow();
  pushed = 0;
  const { cafe, sink, context, page, sent } = await counter(browser, request);
  try {
    const ids: string[] = [];
    for (const [index, name] of ["Ana", "Ben", "Cara", "Dan"].entries()) ids.push(await order(page, cafe, sink, String(index + 1), name));
    await armRing(page);
    const { screen, box, confirm, line } = red(page);
    await expect(screen).toContainText("4 new orders");
    await expect(box).toContainText("Ana");
    await expect(page.getByTestId("ring-line")).toHaveCount(3);
    await expect(confirm).toContainText("Confirm Table 1");

    // two presses on the same spot answer one order: the button rests as the next opens
    await expect(confirm).toBeEnabled();
    const spot = (await confirm.boundingBox())!;
    const [x, y] = [spot.x + spot.width / 2, spot.y + spot.height / 2];
    await page.mouse.click(x, y);
    await page.mouse.click(x, y);
    await expect(box).toContainText("Ben");
    await expect(confirm).toContainText("Confirm Table 2");
    await expect(page.getByTestId("ring-undo-bar")).toContainText("Table 1 confirmed");
    await expect(screen).toContainText("3 new orders");
    await shot(page, SPEC, "00-red-screen-confirmed");
    expect(sent).toEqual([]);

    await page.getByTestId("ring-undo").click();
    await expect(box).toContainText("Ana");
    await expect(screen).toContainText("4 new orders");
    await page.waitForTimeout(5_500);
    expect(sent).toEqual([]);

    // another order only adds to the count: the open one and the button stay where they are
    await expect(confirm).toBeEnabled();
    const before = await confirm.boundingBox();
    await order(page, cafe, sink, "5", "Eva");
    await expect(screen).toContainText("5 new orders");
    await expect(box).toContainText("Ana");
    await expect(confirm).toBeEnabled();
    expect(await confirm.boundingBox()).toEqual(before);
    await expect(page.getByTestId("ring-more")).toContainText("+1 more order");

    // a line opens its order and the other goes back to its line
    await line("Cara").click();
    await expect(box).toContainText("Cara");
    await expect(confirm).toContainText("Confirm Table 3");
    await expect(line("Ana")).toBeVisible();

    // then oldest first; the last one leaves for the Orders page with its Undo
    await confirm.click();
    for (const name of ["Ana", "Ben", "Dan", "Eva"]) {
      await expect(box).toContainText(name);
      await confirm.click();
    }
    await expect(screen).toBeHidden();
    await expect(page.getByTestId("undo-bar")).toContainText("Table 5 confirmed");
    await expect(tabNamed(page, "New 0")).toBeVisible();
    await expect(tabNamed(page, "Making 5")).toBeVisible();
    await expect.poll(() => sent.length, { timeout: 12_000 }).toBe(5);
    expect(new Set(sent.map((one) => one.id)).size).toBe(5);
    expect(sent.every((one) => one.action === "done")).toBe(true);
  } finally {
    await context.close().catch(() => {});
    await sink.close();
  }
});

for (const live of [true, false]) test(`J6b on the red screen a send that fails comes back with why, and another phone's answer is said ${live ? "as it happens" : "at Confirm, with no live connection"}`, async ({ browser, request }) => {
  test.slow();
  pushed = 0;
  const { cafe, sink, context, page, sent, token } = await counter(browser, request, { live });
  try {
    const ids: string[] = [];
    for (const [index, name] of ["Ana", "Ben", "Cara", "Dan"].entries()) ids.push(await order(page, cafe, sink, String(index + 1), name));
    let down = true;
    await page.route(new RegExp(`/counter/orders/${ids[0]}$`), async (route) => (down && route.request().method() === "POST" && route.request().postData()?.includes("\"done\"")
      ? route.abort("internetdisconnected") : route.fallback()));
    await armRing(page);
    const { screen, box, confirm, line } = red(page);
    await confirm.click();
    await expect(box).toContainText("Ben");
    await confirm.click(); // sends Ana's, which does not arrive
    await expect(box).toContainText("Cara");
    await expect(line("Ana")).toContainText("Not saved, so the order is not answered yet.");
    await expect(screen).toContainText("3 new orders");
    await shot(page, SPEC, "00-red-screen-send-failed");

    // another phone answers Cara first: this one's answer changes nothing, and says who did
    await expect(confirm).toBeEnabled();
    const first = await counterApi(request, cafe, token).post(`/orders/${ids[2]}`, { action: "done" });
    expect([200, 204], first.text).toContain(first.status);
    if (live) {
      // no press: the screen names the order another phone took, and opens the oldest, which did not send
      await expect(page.getByTestId("ring-notice")).toContainText("Table 3 · Already confirmed");
      await expect(box).toContainText("Ana");
      await expect(box).toContainText("Not saved");
      await expect(screen).toContainText("2 new orders");
      await expect(line("Cara")).toHaveCount(0);
      down = false;
    } else {
      await confirm.click();
      await expect(box).toContainText("Ana");
      await expect(box).toContainText("Not saved");
      down = false;
    }
    await confirm.click(); // Ana's is held again (with no live connection, Cara's is sent now)
    if (!live) await expect(page.getByTestId("ring-notice")).toContainText("Already confirmed");
    await expect(box).toContainText("Dan");
    await confirm.click();
    await expect(screen).toBeHidden();
    await expect(tabNamed(page, "Making 4")).toBeVisible({ timeout: 12_000 });
    await expect(tabNamed(page, "New 0")).toBeVisible();
    await expect(page.getByTestId("send-failed")).toHaveCount(0);
    // Cara's was answered elsewhere: this phone never sends one for it once it was told
    await expect.poll(() => sent.filter((one) => one.id === ids[2]).length).toBe(live ? 0 : 1);
  } finally {
    await context.close().catch(() => {});
    await sink.close();
  }
});

test("J6b another phone's ignore of the only ringing order closes the red screen and says so on Orders", async ({ browser, request }) => {
  test.slow();
  pushed = 0;
  const { cafe, sink, context, page, sent, token } = await counter(browser, request, { live: true });
  try {
    const orderId = await order(page, cafe, sink, "3", "Cara");
    await armRing(page);
    const { screen, box, confirm } = red(page);
    await expect(box).toContainText("Cara");
    await expect(confirm).toBeEnabled();
    const first = await counterApi(request, cafe, token).post(`/orders/${orderId}`, { action: "ignore" });
    expect([200, 204], first.text).toContain(first.status);
    await expect(screen).toBeHidden();
    await expect(page.getByTestId("cashier-notice")).toHaveCount(1);
    await expect(page.getByTestId("cashier-notice")).toContainText("Table 3 · Ignored on another phone.");
    await expect(tabNamed(page, "New 0")).toBeVisible();
    await expect(tabNamed(page, "Making 0")).toBeVisible();
    expect(sent).toEqual([]);
  } finally {
    await context.close().catch(() => {});
    await sink.close();
  }
});

test("J6b an order another phone confirms leaves New by itself, and the next one is not confirmed by a press already on its way", async ({ browser, request }) => {
  test.slow();
  pushed = 0;
  const { cafe, sink, context, page, sent, token } = await counter(browser, request, { live: true });
  try {
    const ana = await order(page, cafe, sink, "1", "Ana");
    const ben = await order(page, cafe, sink, "2", "Ben");
    await seeOrders(page);
    await expect(open(page)).toContainText("Table 1 · Ana");
    const first = await counterApi(request, cafe, token).post(`/orders/${ana}`, { action: "done" });
    expect([200, 204], first.text).toContain(first.status);
    await expect(open(page)).toContainText("Table 2 · Ben");
    // the press that was meant for Ana
    await page.getByTestId("confirm-order").click();
    await expect(page.getByTestId("undo-bar")).toHaveCount(0);
    await expect(tabNamed(page, "New 1")).toBeVisible();
    await expect(page.getByTestId("cashier-notice")).toHaveCount(1);
    await expect(page.getByTestId("cashier-notice")).toContainText("Table 1 · Already confirmed by");
    await page.waitForTimeout(1100);
    await page.getByTestId("confirm-order").click();
    await expect(page.getByTestId("undo-bar")).toContainText("Table 2 confirmed");
    await expect.poll(() => sent, { timeout: 12_000 }).toEqual([{ id: ben, action: "done" }]);
    await expect(tabNamed(page, "Making 2")).toBeVisible();
    // this phone's own answer is not told back to it
    await expect(page.getByTestId("cashier-notice").filter({ hasText: "Table 2" })).toHaveCount(0);
  } finally {
    await context.close().catch(() => {});
    await sink.close();
  }
});

test("J6b the red screen's sound stops at a press, comes back when orders are left waiting, and Later keeps them in New", async ({ browser, request }) => {
  test.slow();
  pushed = 0;
  const { cafe, sink, context, page, sent } = await counter(browser, request, { clock: true });
  try {
    // what the one ring element was last told: muted is silent
    await page.evaluate(() => {
      const muted = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "muted")!;
      Object.defineProperty(HTMLMediaElement.prototype, "muted", { ...muted,
        set(value: boolean) { (window as unknown as { ringMuted?: boolean }).ringMuted = value; muted.set!.call(this, value); } });
    });
    const silent = () => page.evaluate(() => (window as unknown as { ringMuted?: boolean }).ringMuted);
    await order(page, cafe, sink, "1", "Ana");
    await order(page, cafe, sink, "2", "Ben");
    await armRing(page);
    const { screen, box, line } = red(page);
    await expect.poll(silent).toBe(false);
    await page.waitForTimeout(500);
    await line("Ben").click();
    await expect(box).toContainText("Ben");
    await expect.poll(silent).toBe(true);
    await page.clock.fastForward(15_000);
    await expect.poll(silent).toBe(true);
    await page.clock.fastForward(6_000);
    await expect.poll(silent).toBe(false);
    await expect(box).toContainText("Ben");

    await page.getByTestId("ring-later").click();
    await expect(screen).toBeHidden();
    await expect.poll(silent).toBe(true);
    await expect(tabNamed(page, "New 2")).toBeVisible();
    expect(sent).toEqual([]);
  } finally {
    await context.close().catch(() => {});
    await sink.close();
  }
});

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
  const { cafe, sink, context, page, sent } = await counter(browser, request, { live: true });
  try {
    await order(page, cafe, sink, "5", "Eva");
    await seeOrders(page).catch(() => undefined);
    let down = true;
    await page.route(/\/counter\/orders\/[0-9a-f-]{36}$/, async (route) => (down && route.request().postData()?.includes("\"done\"") ? route.abort() : route.fallback()));
    await press(page, "confirm-order");
    await tabNamed(page, "Making 1").click();
    await expect(tabNamed(page, "New 1")).toBeVisible({ timeout: 10_000 });
    await expect(tabNamed(page, "Making 0")).toBeVisible();
    await expect(page.getByTestId("send-failed")).toContainText("Not saved, so the order is not answered yet.");
    await tabNamed(page, "New 1").click();
    await expect(open(page)).toContainText("Table 5 · Eva");
    await shot(page, SPEC, "02-send-failed");
    // a reload forgets the failed send, not the order: it is still unanswered
    await page.reload();
    await expect(tabNamed(page, "New 1")).toBeVisible({ timeout: 15_000 });
    await expect(tabNamed(page, "Making 0")).toBeVisible();
    await expect(page.getByTestId("send-failed")).toHaveCount(0);
    // the reopened app asks for its one tap, and its live connection rings the order that still waits
    await seeOrders(page);
    await press(page, "confirm-order");
    await tabNamed(page, "Making 1").click();
    await expect(page.getByTestId("send-failed")).toContainText("Not saved", { timeout: 10_000 });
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

test("J6b a confirm whose reply is lost settles by itself, with no online event", async ({ browser, request }) => {
  test.slow();
  pushed = 0;
  const { cafe, sink, context, page, sent } = await counter(browser, request);
  try {
    await order(page, cafe, sink, "8", "Karim");
    await seeOrders(page);
    // the request reaches the Worker and only its reply is lost; the check goes to the same address, so it is lost too
    let cut = true;
    await page.route(/\/counter\/orders\/[0-9a-f-]{36}$/, async (route) => {
      if (!cut) return route.fallback();
      await route.fetch();
      await route.abort("internetdisconnected");
    });
    await press(page, "confirm-order");
    await tabNamed(page, "Making 1").click();
    await expect(page.getByTestId("send-failed")).toContainText("Checking this order", { timeout: 10_000 });
    await tabNamed(page, "New 1").click();
    await shot(page, SPEC, "02-reply-lost");
    // the connection works again, and nothing tells the phone
    cut = false;
    await expect(tabNamed(page, "Making 1")).toBeVisible({ timeout: 40_000 });
    await expect(tabNamed(page, "New 0")).toBeVisible();
    await expect(page.getByTestId("send-failed")).toHaveCount(0);
    expect(sent.length).toBe(1);
    await shot(page, SPEC, "02-reply-lost-settled");
  } finally {
    await context.close().catch(() => {});
    await sink.close();
  }
});

test("J6b one lost reply is checked once, with the order's card open", async ({ browser, request }) => {
  test.slow();
  pushed = 0;
  const { cafe, sink, context, page, sent } = await counter(browser, request);
  try {
    await order(page, cafe, sink, "3", "Rana");
    await seeOrders(page);
    let checks = 0;
    page.on("request", (one) => { if (one.method() === "POST" && /\/counter\/orders\/[0-9a-f-]{36}$/.test(new URL(one.url()).pathname) && one.postData()?.includes("\"check\"")) checks += 1; });
    let lost = false;
    await page.route(/\/counter\/orders\/[0-9a-f-]{36}$/, async (route) => {
      if (lost || !route.request().postData()?.includes("\"done\"")) return route.fallback();
      lost = true;
      await route.fetch();
      await route.abort("internetdisconnected");
    });
    // the card opened as the order rang: only what is asked after Confirm counts
    await expect(open(page)).toContainText("Table 3 · Rana");
    await page.waitForTimeout(1000);
    checks = 0;
    await press(page, "confirm-order");
    await expect(page.getByTestId("cashier-notice")).toContainText("Already confirmed by", { timeout: 15_000 });
    await expect(tabNamed(page, "Making 1")).toBeVisible();
    // past the first wait of the spaced checks: a settled order is not asked about again
    await page.waitForTimeout(7_000);
    expect(checks).toBe(1);
    expect(sent.length).toBe(1);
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

test("J6b an order the customer cancels while it is open in New says so by itself, with nothing to confirm", async ({ browser, request }) => {
  test.slow();
  pushed = 0;
  const { cafe, sink, context, page, sent } = await counter(browser, request, { live: true });
  try {
    const orderId = await order(page, cafe, sink, "3", "Cara");
    await seeOrders(page);
    await expect(open(page)).toContainText("Table 3 · Cara");
    const cancel = await request.post(`${WORKER}/api/pager/${cafe.slug}/cancel`, { data: { orderId } });
    expect(cancel.status(), await cancel.text()).toBe(200);
    await expect(open(page)).toContainText("The customer cancelled this order");
    await expect(open(page)).toContainText("Table 3 · Cara");
    await expect(page.getByTestId("confirm-order")).toHaveCount(0);
    await expect(tabNamed(page, "Making 0")).toBeVisible();
    // the open order says it: no second message at the foot
    await expect(page.getByTestId("cashier-notice")).toHaveCount(0);
    await press(page, "close-order");
    await expect(tabNamed(page, "New 0")).toBeVisible();
    await expect(tabNamed(page, "Making 0")).toBeVisible();
    expect(sent).toEqual([]);
  } finally {
    await context.close().catch(() => {});
    await sink.close();
  }
});

test("J6b an order the customer cancelled is never shown as confirmed, with no live connection", async ({ browser, request }) => {
  test.slow();
  pushed = 0;
  const { cafe, sink, context, page } = await counter(browser, request, { live: false });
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

test("J6b Show on the notice of an order staff cancelled opens it, to be read and closed", async ({ browser, request }) => {
  test.slow();
  pushed = 0;
  const { cafe, sink, context, page, token } = await counter(browser, request, { live: false });
  try {
    const orderId = await order(page, cafe, sink, "3", "Cara");
    await seeOrders(page);
    await expect(open(page)).toContainText("Table 3 · Cara");
    // another phone confirms it and cancels it; this one hears of it from its own Confirm
    const other = counterApi(request, cafe, token);
    for (const [path, body] of [[`/orders/${orderId}`, { action: "done" }], [`/orders/${orderId}/cancel`, {}]] as const) {
      const answer = await other.post(path, body);
      expect(answer.status, answer.text).toBeLessThan(300);
    }
    await press(page, "confirm-order");
    await tabNamed(page, "Making 1").click();
    const notice = page.getByTestId("cashier-notice");
    await expect(notice).toContainText("Staff cancelled this order.", { timeout: 10_000 });
    await expect(tabNamed(page, "Making 0")).toBeVisible();
    await expect(tabNamed(page, "New 0")).toBeVisible();
    await notice.getByRole("button", { name: "Show", exact: true }).click();
    await expect(open(page)).toContainText("Table 3 · Cara");
    await expect(open(page)).toContainText("Staff cancelled this order");
    await expect(open(page)).not.toContainText("The customer cancelled");
    await expect(page.getByTestId("confirm-order")).toHaveCount(0);
    await shot(page, SPEC, "05-staff-cancelled-shown");
    await press(page, "close-order");
    await expect(tabNamed(page, "New 0")).toBeVisible();
    await expect(open(page)).toHaveCount(0);
  } finally {
    await context.close().catch(() => {});
    await sink.close();
  }
});

test("J6b on the red screen a customer's cancel takes the place of Confirm by itself", async ({ browser, request }) => {
  test.slow();
  pushed = 0;
  const { cafe, sink, context, page, sent } = await counter(browser, request, { live: true });
  const cancel = async (orderId: string) => {
    const answer = await request.post(`${WORKER}/api/pager/${cafe.slug}/cancel`, { data: { orderId } });
    expect(answer.status(), await answer.text()).toBe(200);
  };
  try {
    const ana = await order(page, cafe, sink, "1", "Ana");
    const ben = await order(page, cafe, sink, "2", "Ben");
    await armRing(page);
    const { screen, box, confirm } = red(page);
    const said = page.getByTestId("ring-cancelled"), next = page.getByTestId("ring-next");
    await expect(box).toContainText("Ana");

    await cancel(ana);
    await expect(said).toContainText("The customer cancelled this order");
    await expect(box).toContainText("Ana");
    await expect(confirm).toHaveCount(0);
    await expect(page.getByTestId("ring-later")).toHaveCount(0);
    await next.click();
    await expect(box).toContainText("Ben");
    await expect(said).toHaveCount(0);

    // the only one: the screen stays until the press, which closes it
    await cancel(ben);
    await expect(said).toBeVisible();
    await expect(screen).toContainText("Order cancelled");
    await expect(next).toHaveText("Close");
    await next.click();
    await expect(screen).toBeHidden();
    await expect(tabNamed(page, "Making 0")).toBeVisible();
    expect(sent).toEqual([]);
  } finally {
    await context.close().catch(() => {});
    await sink.close();
  }
});

test("J6b on the red screen a customer's cancel takes the place of Confirm, told or refused, with no live connection", async ({ browser, request }) => {
  test.slow();
  pushed = 0;
  const { cafe, sink, context, page, sent } = await counter(browser, request, { live: false });
  const cancel = async (orderId: string) => {
    const answer = await request.post(`${WORKER}/api/pager/${cafe.slug}/cancel`, { data: { orderId } });
    expect(answer.status(), await answer.text()).toBe(200);
  };
  /** What the service worker says to the open app when the cancel notification arrives (public/pager-sw.js). */
  const tell = (orderId: string) => page.evaluate((id) => { navigator.serviceWorker.dispatchEvent(new MessageEvent("message", { data: { type: "nextap-order-marks", cancelled: [id] } })); }, orderId);
  try {
    const ana = await order(page, cafe, sink, "1", "Ana");
    const ben = await order(page, cafe, sink, "2", "Ben");
    await armRing(page);
    const { screen, box, confirm } = red(page);
    const said = page.getByTestId("ring-cancelled"), next = page.getByTestId("ring-next");
    await expect(box).toContainText("Ana");

    await cancel(ana);
    await tell(ana);
    await expect(said).toContainText("The customer cancelled this order");
    await expect(box).toContainText("Ana");
    await expect(confirm).toHaveCount(0);
    await expect(page.getByTestId("ring-later")).toHaveCount(0);
    await expect(screen).toContainText("New order");
    await shot(page, SPEC, "00d-red-screen-cancelled");
    await next.click();
    await expect(box).toContainText("Ben");
    await expect(said).toHaveCount(0);

    // not told: the server refuses the press, and the screen says the same words
    await order(page, cafe, sink, "3", "Cara");
    await cancel(ben);
    await expect(confirm).toContainText("Confirm Table 2");
    await confirm.click();
    await expect(box).toContainText("Cara");
    await expect(page.getByTestId("ring-notice")).toContainText("The customer cancelled this order.", { timeout: 12_000 });
    expect(sent.map((one) => one.id)).toEqual([ben]);

    // the only one: the screen stays until the press, which closes it
    const cara = await page.evaluate(() => new Promise<string>((done) => {
      indexedDB.open("nextap-orders", 1).onsuccess = (event) => {
        const rows = (event.target as IDBOpenDBRequest).result.transaction("orders").objectStore("orders").getAll();
        rows.onsuccess = () => done((rows.result as Array<{ k: string; name?: string }>).find((row) => row.name === "Cara")!.k);
      };
    }));
    await cancel(cara);
    await tell(cara);
    await expect(said).toBeVisible();
    await expect(screen).toContainText("Order cancelled");
    await expect(next).toHaveText("Close");
    await next.click();
    await expect(screen).toBeHidden();
    expect(sent.map((one) => one.id)).toEqual([ben]);
  } finally {
    await context.close().catch(() => {});
    await sink.close();
  }
});

test("J6b the red screen writes the customer's card, the offers, an offer price, and a free item the Confirm finds ready", async ({ browser, request }) => {
  test.slow();
  pushed = 0;
  const { cafe, sink, context, page } = await counter(browser, request);
  // the Worker's answer for a customer whose card is full (the card's own rules are J7's)
  await page.route(/\/counter\/orders\/[0-9a-f-]{36}$/, (route) => route.request().method() !== "POST" ? route.fallback()
    : route.fulfill({ json: { stamp: { ok: true, card: { firstName: null, stamps: 8, stampsNeeded: 8, rewardsReady: 1 } } } }));
  try {
    const answer = await sendGuestOrder(cafe.slug, { table: "4", name: "Salma", phone: "01012345678" });
    expect(answer.status, answer.text).toBe(202);
    const push = (await waitForPushes(sink, ++pushed))[0]!.payload;
    // the Worker read the number's card for staff: none yet; the screen below shows one that has been used
    expect(push.lc).toEqual([0, expect.any(Number), 0, 0]);
    const offered = { ...push, lc: [3, 8, 0, 2], items: [{ n: "Spanish latte", q: 2, o: ["Size: Large"], p: 19000, d: 1 }, { n: "Butter croissant", q: 1, p: 4500 }],
      of: ["Morning offer 10%"], om: [2350], pr: { s: 23500, t: 21150, c: "EGP" } } as typeof push;
    await keepAsWorker(page, cafe, offered);
    await deliverToCounter(page, cafe, offered);
    await order(page, cafe, sink, "7", "Omar");
    await armRing(page);
    const { box, confirm } = red(page);
    await expect(box).toContainText("Free items taken: 2 · Stamps 3 of 8");
    await expect(page.getByTestId("ring-offers")).toContainText("Morning offer 10%");
    await expect(page.getByTestId("ring-offers")).toContainText("23.50");
    await expect(page.getByTestId("ring-on-offer")).toHaveCount(1);
    await expect(confirm).toContainText("211.50");
    await expect(confirm).toBeEnabled();
    await shot(page, SPEC, "00e-red-screen-offers");
    await confirm.click();
    await expect(box).toContainText("Omar");
    await expect(page.getByTestId("ring-notice")).toContainText("free item ready", { timeout: 12_000 });
    await shot(page, SPEC, "00f-red-screen-free-item");
  } finally {
    await context.close().catch(() => {});
    await sink.close();
  }
});

test("J6b a delivery keeps its address and building in New, in Making, after a reload and in Ready", async ({ browser, request }) => {
  test.slow();
  pushed = 0;
  // no live connection: the order comes only by its push, as the phone keeps it
  const { cafe, sink, context, page, sent } = await counter(browser, request, { live: false });
  const showsPlace = async (where: string) => {
    const box = open(page).getByTestId("contact-details");
    await expect(box, `the address in ${where}`).toContainText("12 Tahrir St, Dokki");
    await expect(box, `the building in ${where}`).toContainText("Tower B, flat 5");
  };
  try {
    const answer = await sendGuestOrder(cafe.slug, { mode: "delivery", phone: "01012345678", details: "12 Tahrir St, Dokki", building: "Tower B, flat 5" });
    expect(answer.status, answer.text).toBe(202);
    const push = (await waitForPushes(sink, ++pushed))[0]!.payload;
    await keepAsWorker(page, cafe, push);
    await deliverToCounter(page, cafe, push);
    await seeOrders(page);
    await showsPlace("New");
    await press(page, "confirm-order");
    await tabNamed(page, "Making 1").click();
    await expect.poll(() => sent.length).toBe(1);
    await showsPlace("Making");
    // reloaded once the phone has saved the confirm (which also stamps the card): a reload in the instant before that is another case
    await expect.poll(() => keptState(page, String(answer.json.orderId))).toBe("stamped");
    await page.reload();
    await page.getByTestId("counter-tap-gate").click({ timeout: 20_000 });
    await expect(tabNamed(page, "Making 1")).toBeVisible({ timeout: 15_000 });
    await tabNamed(page, "Making 1").click();
    await showsPlace("Making after a reload");
    await shot(page, SPEC, "06-delivery-after-reload");
    await press(page, "cashier-ready");
    await tabNamed(page, "Ready 1").click();
    await showsPlace("Ready");
  } finally {
    await context.close().catch(() => {});
    await sink.close();
  }
});

test("J6b a reload the instant a Confirm's reply comes never loses the order: it is in Making, five times over", async ({ browser, request }) => {
  test.setTimeout(150_000);
  pushed = 0;
  const { cafe, sink, context, page } = await counter(browser, request);
  const lost: number[] = [];
  try {
    for (let turn = 1; turn <= 5; turn += 1) {
      const id = await order(page, cafe, sink, String(turn), `Guest ${turn}`);
      await seeOrders(page);
      // the page opens on Making when that is where the orders are
      await tabNamed(page, "New 1").click();
      await press(page, "confirm-order");
      const replied = page.waitForResponse((response) => response.url().endsWith(`/counter/orders/${id}`) && response.request().postData()?.includes('"done"') === true);
      // leaving New sends the held answer
      await page.getByRole("tab", { name: /^Making/ }).click();
      await replied;
      await page.reload();
      await page.getByTestId("counter-tap-gate").click({ timeout: 20_000 });
      // every order so far that is not already known to be lost
      await expect(tabNamed(page, `Making ${turn - lost.length}`)).toBeVisible({ timeout: 8_000 }).catch(() => { lost.push(turn); });
    }
    expect(lost, "the turns whose order was on no tab after the reload").toEqual([]);
    await expect(tabNamed(page, "New 0")).toBeVisible();
  } finally {
    await context.close().catch(() => {});
    await sink.close();
  }
});

test("J6b a tier 2 cashier phone confirms orders and has no Stamps", async ({ browser, request }) => {
  test.slow();
  pushed = 0;
  const { cafe, sink, context, page } = await counter(browser, request, { tier: 2, loyalty: false });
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
