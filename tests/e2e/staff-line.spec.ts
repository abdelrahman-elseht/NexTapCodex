// A cashier's taps over the open live connection (apps/owner/unrung/line.ts, order-book-staff-calls.ts) in a real browser: with
// a real session the Confirm leaves on the WebSocket and no request is made; once that session is signed out the
// connection refuses the tap and the request goes out instead, so the cashier sees no difference. The other journeys run with
// test identities and no session, so their taps are all requests, as from an app or Worker without the line.
import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { armRing, createLiveCafe, createStaff, deliverToCounter, lockCounterPhone, openCounterPhone, setLoyalty, signInCashier } from "./journey-cashier";
import { evidenceDir, isPhoneProject, OWNER_APP, shot, uid, WORKER } from "./journey-helpers";
import { sendGuestOrder } from "./journey-guest";
import { openLocalDb, waitForPushes } from "./journey-push";

const SPEC = "staff-line";
test.beforeEach(() => { test.skip(!isPhoneProject(test.info()), "Journeys run once on the 390x844 phone project."); });
test.beforeAll(() => { evidenceDir(SPEC); });

/** A live session of the identity that locked the counter phone, as an emailed code would open it (security/owner-sign-in.ts).
 * Written straight into the local D1: several seeded identities share this address, and a code would pick another. */
function session(lockId: string): string {
  const token = randomBytes(32).toString("base64url"), db = openLocalDb();
  try {
    db.prepare(`INSERT INTO owner_sessions (token_digest,issuer,subject,verified_email,email_key,created_at,expires_at)
      SELECT ?,i.issuer,i.subject,i.verified_email,i.email_key,?,'2099-01-01T00:00:00.000Z' FROM counter_locks l JOIN owner_identities i ON i.id=l.identity_id WHERE l.id=?`)
      .run(createHash("sha256").update(token).digest("hex"), new Date().toISOString(), lockId);
  } finally { db.close(); }
  return token;
}

test("a cashier's Confirm goes over the live connection, and by request once its session is signed out", async ({ browser, request }) => {
  test.slow();
  const { cafe, sink } = await createLiveCafe(request, { name: `Line Cafe ${uid()}`, menu: 4 });
  const staff = await createStaff(request, cafe);
  await setLoyalty(request, cafe);
  const lock = await lockCounterPhone(request, cafe, "Line counter");
  const { context, page } = await openCounterPhone(browser, cafe, lock.token, { ring: true });
  try {
    const token = session(lock.lockId);
    await context.addCookies([{ name: "__Host-nextap_owner_session", value: token, url: OWNER_APP.replace("http:", "https:"), secure: true, httpOnly: true, sameSite: "Strict" }]);
    const calls: string[] = [], answers: string[] = [], requests: string[] = [];
    page.on("websocket", (socket) => {
      socket.on("framesent", ({ payload }) => { if (String(payload).startsWith("call ")) calls.push(String(payload)); });
      socket.on("framereceived", ({ payload }) => { if (String(payload).startsWith("{\"type\":\"answer\"")) answers.push(String(payload)); });
    });
    page.on("request", (one) => { if (one.method() === "POST" && /\/counter\/orders\/[0-9a-f-]{36}$/.test(new URL(one.url()).pathname)) requests.push(String(one.postData())); });
    await page.reload();
    await signInCashier(page, staff.cashierName, staff.cashierPin);
    await expect(page.getByTestId("cashier-bottom")).toBeVisible({ timeout: 15_000 });

    const confirm = async (table: string, name: string, n: number) => {
      const sent = await sendGuestOrder(cafe.slug, { table, name });
      expect(sent.status, sent.text).toBe(202);
      const id = String(sent.json.orderId);
      const push = (await waitForPushes(sink, n)).map((entry) => entry.payload).find((payload) => payload.o === id)!;
      await deliverToCounter(page, cafe, push);
      await armRing(page);
      await expect(page.getByTestId("ring-confirm")).toContainText(`Confirm Table ${table}`);
      await page.getByTestId("ring-confirm").click();
      await expect(page.getByRole("tab", { name: `Making ${n}`, exact: true })).toBeVisible({ timeout: 15_000 });
      return id;
    };
    const first = await confirm("1", "Ana", 1);
    // it leaves five seconds later, once Undo is over; the card's own check may have gone before it
    await expect.poll(() => calls.some((call) => call.includes(first) && call.includes("done")), { timeout: 15_000 }).toBe(true);
    const n = (JSON.parse(calls.find((call) => call.includes(first) && call.includes("done"))!.slice(5)) as { n: number }).n;
    await expect.poll(() => answers.map((text) => JSON.parse(text) as { n: number; status: number }).find((one) => one.n === n)?.status, { timeout: 15_000 }).toBeLessThan(300);
    expect(requests.filter((body) => body.includes("done"))).toEqual([]);
    await shot(page, SPEC, "01-confirmed-over-the-line");

    // signed out elsewhere: the connection's tap is refused, the request has the last word (this phone's test identity)
    await page.request.post(`${WORKER}/owner/sign-out`, { headers: { origin: WORKER, cookie: `__Host-nextap_owner_session=${token}` } });
    const second = await confirm("2", "Ben", 2);
    await expect.poll(() => requests.filter((body) => body.includes("done")).length, { timeout: 15_000 }).toBe(1);
    expect(requests.some((body) => body.includes("done"))).toBe(true);
    expect(second).not.toBe(first);
    await expect(page.getByText(/could not|not sent|try again/i)).toHaveCount(0);
    await shot(page, SPEC, "02-confirmed-by-request");
  } finally {
    await context.close().catch(() => undefined);
    await sink.close();
  }
});
