// Journey J6: the cashier. The owner sets counter staff and PINs, a second browser context is the locked counter phone:
// wrong PIN five times, an order arrives with the red ring screen, the Late badge appears after the owner's minutes (page
// clock), the cashier answers, stamps a card (daily cap, undo inside and after the window), gives the free item with the
// guest's free-item code, and an order code is refused when too old or too far ahead. Evidence: ...\product-s7\journey-j6-cashier\ (video).
import { expect, test } from "@playwright/test";
import {
  armRing, counterApi, createLiveCafe, createStaff, deliverToCounter, lockCounterPhone, openCounterPhone, setLoyalty, signInCashier,
} from "./journey-cashier";
import { evidenceDir, isPhoneProject, MOBILE, ownerApi, record, saveVideo, shot, uid, WORKER, type Json } from "./journey-helpers";
import { sendGuestOrder } from "./journey-guest";
import { waitForPushes } from "./journey-push";

const SPEC = "journey-j6-cashier";

test.use({ viewport: MOBILE, reducedMotion: "no-preference" });
test.beforeEach(() => { test.skip(!isPhoneProject(test.info()), "Journeys run once on the 390x844 phone project."); });
test.beforeAll(() => { evidenceDir(SPEC); });

const phoneNumber = () => `0115${String(Math.floor(Math.random() * 9_000_000) + 1_000_000)}`;
const key = () => crypto.randomUUID();
const orderBody = (table: string, name: string, items = [{ name: "Flat white", quantity: 1 }]) => ({ idempotencyKey: key(), mode: "dine_in", tableNumber: table, customerName: name, items });

test("J6 owner sets up the counter, a wrong PIN five times locks the cashier out for a while, the right PIN signs in", async ({ browser, request }) => {
  test.slow();
  const { cafe, sink } = await createLiveCafe(request, { name: `Pin Cafe ${uid()}`, menu: 4 });
  try {
    const staff = await createStaff(request, cafe);
    await setLoyalty(request, cafe);
    const owner = await ownerApi(request, cafe).get<{ cashiers: Array<{ name: string; role: string }> }>("/loyalty/settings");
    expect(owner.status).toBe(200);
    expect(JSON.stringify(owner.json)).toContain(staff.cashierName);
    const lock = await lockCounterPhone(request, cafe, "Front counter");
    const { context, page } = await openCounterPhone(browser, cafe, lock.token, { ring: false, video: SPEC });
    try {
      const region = page.getByRole("region", { name: "Who is at the counter?" });
      await expect(region).toBeVisible({ timeout: 30_000 });
      await expect(region.getByRole("button", { name: staff.cashierName })).toBeVisible();
      await shot(page, SPEC, "01-who-is-at-the-counter");
      const messages: string[] = [];
      for (let attempt = 1; attempt <= 5; attempt += 1) {
        if (await region.isVisible().catch(() => false)) await region.getByRole("button", { name: staff.cashierName }).click();
        for (const digit of "0000") await page.getByRole("button", { name: digit, exact: true }).click();
        await page.getByRole("button", { name: "OK", exact: true }).click();
        const alert = page.getByRole("alert").first();
        await expect(alert).toBeVisible({ timeout: 10_000 });
        messages.push(await alert.innerText());
      }
      await shot(page, SPEC, "02-five-wrong-pins");
      // The server counts the 5th wrong PIN and locks after it: tries 1-5 answer "Wrong PIN.", the next try (the right PIN) meets the lock.
      for (const message of messages) expect(message).toContain("Wrong PIN");
      // even the right PIN is refused during the lock
      for (const digit of staff.cashierPin) await page.getByRole("button", { name: digit, exact: true }).click();
      await page.getByRole("button", { name: "OK", exact: true }).click();
      await expect(page.getByRole("alert").first()).toContainText("Too many wrong PINs");
      await shot(page, SPEC, "03-right-pin-refused-while-locked");
      record(SPEC, "wrong-pin", { messages });
      // the other person (the manager) is not locked
      await page.getByRole("button", { name: "Back" }).click();
      await signInCashier(page, staff.managerName, staff.managerPin);
      await page.getByTestId("nav-more").click();
      await expect(page.getByTestId("more-sign-out")).toContainText(staff.managerName, { timeout: 10_000 });
      await shot(page, SPEC, "04-manager-signed-in");
      await saveVideo(page, SPEC, "j6-wrong-pin");
    } finally {
      await context.close().catch(() => {});
    }
  } finally {
    await sink.close();
  }
});

test("J6 an order rings the counter, turns Late after the owner's five minutes, and Confirm answers it", async ({ browser, request }) => {
  test.slow();
  test.setTimeout(180_000);
  const { cafe, sink } = await createLiveCafe(request, { name: `Ring Cafe ${uid()}`, menu: 4 });
  try {
    const staff = await createStaff(request, cafe);
    await setLoyalty(request, cafe);
    const lock = await lockCounterPhone(request, cafe, "Ring counter");
    const { context, page } = await openCounterPhone(browser, cafe, lock.token, { ring: true, clock: true, video: SPEC });
    try {
      await signInCashier(page, staff.cashierName, staff.cashierPin);
      await expect(page.getByTestId("cashier-bottom")).toBeVisible({ timeout: 15_000 });
      await shot(page, SPEC, "05-signed-in-waiting-for-orders");

      // a guest sends a table order: the Worker pushes it to the sink phone, the sink payload goes to the open counter screen
      const sent = await request.post(`${WORKER}/api/pager/${cafe.slug}`, { data: orderBody("4", "Karim", [{ name: "Flat white", quantity: 2 }]) });
      expect(sent.status(), await sent.text()).toBe(202);
      const [push] = await waitForPushes(sink, 1);
      await deliverToCounter(page, cafe, push!.payload);
      await armRing(page);
      const ring = page.getByRole("alertdialog");
      await expect(ring).toBeVisible({ timeout: 10_000 });
      await expect(ring).toContainText("Karim");
      await expect(ring).toContainText("Flat white");
      await expect(page.getByTestId("late-badge")).toHaveCount(0);
      await shot(page, SPEC, "06-ring-screen-fresh");

      // five minutes and a little more on the page clock: the Late badge shows on the same order
      await page.clock.fastForward(5 * 60_000 + 5_000);
      await expect(page.getByTestId("late-badge").first()).toBeVisible({ timeout: 10_000 });
      await expect(page.getByTestId("late-badge").first()).toHaveText(/Late/);
      await shot(page, SPEC, "07-ring-screen-late");

      // Later leaves it in New; Confirm there marks it done on the server (after the Undo seconds) and the badge goes
      await ring.getByRole("button", { name: "Later" }).click();
      const confirm = page.getByRole("button", { name: /^Confirm order/ });
      await expect(confirm).toBeVisible({ timeout: 15_000 });
      await expect(page.getByTestId("late-badge").first()).toBeVisible();
      await shot(page, SPEC, "08-order-open-late");
      const marked = page.waitForResponse((response) => /\/counter\/orders\/[0-9a-f-]{36}$/.test(new URL(response.url()).pathname) && response.request().postData()?.includes('"done"') === true);
      await confirm.click();
      await expect(page.getByTestId("undo-bar")).toBeVisible();
      await page.clock.fastForward(5_500);
      expect((await marked).status()).toBeLessThan(300);
      await expect(page.getByTestId("late-badge")).toHaveCount(0, { timeout: 10_000 });
      await expect(page.getByRole("tab", { name: "Making 1", exact: true })).toBeVisible();
      await shot(page, SPEC, "09-order-confirmed");
      record(SPEC, "ring-and-late", { orderId: push!.payload.o, lateAfterMinutes: 5, answered: true });
      await saveVideo(page, SPEC, "j6-ring-late-answer");
    } finally {
      await context.close().catch(() => {});
    }
  } finally {
    await sink.close();
  }
});

test("J6 stamps: add through the cashier screen, the daily cap stops the next guest, undo works inside its window and not after it", async ({ browser, request }) => {
  test.slow();
  test.setTimeout(240_000);
  const { cafe, sink } = await createLiveCafe(request, { name: `Stamp Cafe ${uid()}`, menu: 4 });
  try {
    const staff = await createStaff(request, cafe);
    await setLoyalty(request, cafe, { stampsNeeded: 5, cooldownMinutes: 0, cashierDailyCap: 3, undoMinutes: 1 });
    const lock = await lockCounterPhone(request, cafe, "Stamp counter");
    const { context, page } = await openCounterPhone(browser, cafe, lock.token, { ring: false, video: SPEC });
    try {
      await signInCashier(page, staff.cashierName, staff.cashierPin);
      await page.getByTestId("nav-stamps").click({ timeout: 15_000 });
      const first = phoneNumber();
      await page.getByPlaceholder("01x xxxx xxxx").fill(first);
      await page.getByRole("button", { name: "Add stamp" }).click();
      await expect(page.getByText("Stamp added.")).toBeVisible({ timeout: 10_000 });
      await expect(page.getByText(/1 of 5 stamps/)).toBeVisible();
      await shot(page, SPEC, "10-stamp-added");

      // undo inside the window through the screen
      await page.getByRole("button", { name: "Undo last stamp" }).click();
      await expect(page.getByText("Last stamp undone.")).toBeVisible({ timeout: 10_000 });
      await shot(page, SPEC, "11-stamp-undone");

      // the cap is 3 stamps a day for this cashier: the undone one does not count back, so two more are allowed here, the next refused
      const counter = counterApi(request, cafe, lock.token);
      const signIn = await counter.post("/sign-in", { cashierId: staff.cashierId, pin: staff.cashierPin });
      expect(signIn.status, signIn.text).toBeLessThan(300);
      const results: number[] = [];
      let capBody = "";
      for (let index = 0; index < 4; index += 1) {
        const stamp = await counter.post("/stamp", { phone: phoneNumber(), idempotencyKey: key() });
        results.push(stamp.status);
        if (stamp.status >= 400) { capBody = stamp.text; break; }
      }
      record(SPEC, "daily-cap", { cap: 3, statuses: results, refusedBody: capBody.slice(0, 160) });
      expect(capBody, "the stamp over the daily cap is refused with the cap").toContain("cashier_daily_cap");
      expect(results.filter((status) => status < 300).length).toBeGreaterThanOrEqual(2);

      // after the undo window (1 minute): a stamp can no longer be undone
      await setLoyalty(request, cafe, { stampsNeeded: 5, cooldownMinutes: 0, cashierDailyCap: 50, undoMinutes: 1 });
      const late = phoneNumber();
      const stamped = await counter.post<{ card: { lastStampEventId: string } }>("/stamp", { phone: late, idempotencyKey: key() });
      expect(stamped.status, stamped.text).toBeLessThan(300);
      const eventId = stamped.json.card.lastStampEventId;
      await page.waitForTimeout(62_000);
      const undo = await counter.post("/undo", { phone: late, eventId });
      record(SPEC, "undo-after-window", { status: undo.status, body: undo.text.slice(0, 120) });
      expect(undo.status).toBe(409);
      expect(undo.text).toContain("undo_unavailable");
      await saveVideo(page, SPEC, "j6-stamps");
    } finally {
      await context.close().catch(() => {});
    }
  } finally {
    await sink.close();
  }
});

test("J6 free item: five stamps make one ready, the guest's free-item code gives it once, a second try is refused", async ({ request }) => {
  test.slow();
  const { cafe, sink } = await createLiveCafe(request, { name: `Free Cafe ${uid()}`, menu: 4 });
  try {
    const staff = await createStaff(request, cafe);
    await setLoyalty(request, cafe, { stampsNeeded: 2, cooldownMinutes: 0, cashierDailyCap: 50, undoMinutes: 10 });
    const lock = await lockCounterPhone(request, cafe, "Free counter");
    const counter = counterApi(request, cafe, lock.token);
    expect((await counter.post("/sign-in", { cashierId: staff.cashierId, pin: staff.cashierPin })).status).toBeLessThan(300);
    const phone = phoneNumber();
    expect((await counter.post("/stamp", { phone, idempotencyKey: key() })).status).toBeLessThan(300);
    // the guest orders with the number and sets their gift PIN with the token that order answers, before a gift is ready
    const sent = await sendGuestOrder(cafe.slug, { table: "2", name: "Gift", phone });
    expect(sent.status, sent.text).toBe(202);
    const pin = async <T>(call: string, data: Record<string, string>) => {
      const response = await request.post(`${WORKER}/api/loyalty/pin/${cafe.slug}/${call}`, { data });
      expect(response.status(), await response.text()).toBe(200);
      return await response.json() as T;
    };
    await pin("set", { token: sent.json.cardToken as string, pin: "2580" });
    expect((await counter.post("/stamp", { phone, idempotencyKey: key() })).status).toBeLessThan(300);
    const card = await counter.post<{ card: { rewardsReady: number; rewardsRedeemed: number } }>("/lookup", { phone });
    expect(card.json.card.rewardsReady).toBe(1);
    // the token in staff's link gives nothing; the code the guest's phone holds after their PIN does
    const link = await ownerApi(request, cafe).post<{ token: string }>("/loyalty/card-link", { phone });
    expect(link.status, link.text).toBe(201);
    expect((await counter.post("/redeem-token", { token: link.json.token, expectedRewardsRedeemed: 0, idempotencyKey: key() })).status).toBe(404);
    const { code } = await pin<{ code: string }>("unlock", { phone, pin: "2580" });
    const byCode = await counter.post<{ card: { rewardsReady: number } }>("/lookup-token", { token: code });
    expect(byCode.status, byCode.text).toBe(200);
    expect(byCode.json.card.rewardsReady).toBe(1);
    const given = await counter.post<{ card: { rewardsReady: number; rewardsRedeemed: number } }>("/redeem-token", { token: code, expectedRewardsRedeemed: 0, idempotencyKey: key() });
    expect(given.status, given.text).toBe(200);
    expect(given.json.card.rewardsRedeemed).toBe(1);
    expect(given.json.card.rewardsReady).toBe(0);
    const again = await counter.post("/redeem-token", { token: code, expectedRewardsRedeemed: 1, idempotencyKey: key() });
    record(SPEC, "free-item", { firstStatus: given.status, secondStatus: again.status, secondBody: again.text.slice(0, 120) });
    expect(again.status, "the same code a second time is refused").toBeGreaterThanOrEqual(400);
  } finally {
    await sink.close();
  }
});

test("J6 an order code older than 3 hours or 15 minutes ahead is refused with a clear reason, a fresh one is taken", async ({ request }) => {
  test.slow();
  const { cafe, sink } = await createLiveCafe(request, { name: `Code Cafe ${uid()}`, menu: 4 });
  try {
    const staff = await createStaff(request, cafe);
    await setLoyalty(request, cafe);
    const lock = await lockCounterPhone(request, cafe, "Code counter");
    const counter = counterApi(request, cafe, lock.token);
    expect((await counter.post("/sign-in", { cashierId: staff.cashierId, pin: staff.cashierPin })).status).toBeLessThan(300);
    const scan = (orderedAt: number, extra: Json = {}) => counter.post("/orders/scan", { orderId: crypto.randomUUID(), tableNumber: "3", customerName: "Dina", items: [{ name: "Flat white", quantity: 1 }], orderedAt, ...extra });
    const now = Date.now();
    const old = await scan(now - 3 * 3_600_000 - 5 * 60_000);
    const ahead = await scan(now + 20 * 60_000);
    const fresh = await scan(now - 60_000);
    record(SPEC, "order-code-age", { oldStatus: old.status, aheadStatus: ahead.status, freshStatus: fresh.status, oldBody: old.text.slice(0, 80), aheadBody: ahead.text.slice(0, 80) });
    expect(old.status).toBe(422);
    expect(old.text).toContain("order_code_too_old");
    expect(ahead.status).toBe(422);
    expect(ahead.text).toContain("order_code_ahead");
    expect(fresh.status, fresh.text).toBeLessThan(300);
    const pushes = await waitForPushes(sink, 1);
    expect(pushes.length).toBe(1);
  } finally {
    await sink.close();
  }
});

test.fixme("J6 ring sound plays on the counter phone", async () => {
  // Headless Chromium has no audio output to listen to; the red ring screen and its tap gate are checked above, the sound is not.
});

test.fixme("J6 scanning the guest's order code with the cashier camera", async () => {
  // The cashier screen reads codes with the camera only (order-code-scan.tsx; this run has no camera); it has no typed-code field.
  // The same codes are checked through the counter route above and through the waiter page's paste box in journey-j7-waiter.spec.ts.
});
