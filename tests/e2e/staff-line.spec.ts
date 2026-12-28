// A cashier's taps over the open live connection (apps/owner/unrung/line.ts, order-book-staff-calls.ts) in a real browser: with
// a real emailed-code session the Confirm leaves on the WebSocket and no request is made; once that session is signed out the
// connection refuses the tap and the request goes out instead, so the cashier sees no difference. The other journeys run with
// test identities and no session, so their taps are all requests, as from an app or Worker without the line.
import { expect, test, type Page } from "@playwright/test";
import { armRing, createLiveCafe, createStaff, deliverToCounter, lockCounterPhone, openCounterPhone, setLoyalty, signInCashier } from "./journey-cashier";
import { evidenceDir, isPhoneProject, OWNER_APP, shot, uid, WORKER } from "./journey-helpers";
import { sendGuestOrder } from "./journey-guest";
import { waitForPushes } from "./journey-push";

const SPEC = "staff-line";
test.beforeEach(() => { test.skip(!isPhoneProject(test.info()), "Journeys run once on the 390x844 phone project."); });
test.beforeAll(() => { evidenceDir(SPEC); });

/** Signs the test owner in with a code, as an owner does; local runs answer the code itself. */
async function session(page: Page): Promise<string> {
  const headers = { origin: WORKER, "content-type": "application/json" }, email = "owner@example.test";
  const asked = await page.request.post(`${WORKER}/owner/sign-in/code`, { headers, data: { email, locale: "en" } });
  const { devCode } = await asked.json() as { devCode?: string };
  expect(devCode, await asked.text()).toMatch(/^\d{6}$/);
  const signedIn = await page.request.post(`${WORKER}/owner/sign-in/verify`, { headers, data: { email, code: devCode } });
  const cookie = /__Host-nextap_owner_session=([^;]+)/.exec(signedIn.headers()["set-cookie"] ?? "")?.[1];
  expect(cookie, await signedIn.text()).toBeTruthy();
  return cookie!;
}

test("a cashier's Confirm goes over the live connection, and by request once its session is signed out", async ({ browser, request }) => {
  test.slow();
  const { cafe, sink } = await createLiveCafe(request, { name: `Line Cafe ${uid()}`, menu: 4 });
  const staff = await createStaff(request, cafe);
  await setLoyalty(request, cafe);
  const lock = await lockCounterPhone(request, cafe, "Line counter");
  const { context, page } = await openCounterPhone(browser, cafe, lock.token, { ring: true });
  try {
    const token = await session(page);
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
      // it leaves five seconds later, once Undo is over
      await expect(page.getByRole("tab", { name: `Making ${n}`, exact: true })).toBeVisible({ timeout: 15_000 });
      return id;
    };
    const first = await confirm("1", "Ana", 1);
    await expect.poll(() => answers.length, { timeout: 15_000 }).toBeGreaterThan(0);
    expect(calls.some((call) => call.includes(first) && call.includes("done"))).toBe(true);
    expect(requests.filter((body) => body.includes("done"))).toEqual([]);
    await shot(page, SPEC, "01-confirmed-over-the-line");

    // signed out elsewhere: the connection's tap is refused, the request has the last word (this phone's test identity)
    await page.request.post(`${WORKER}/owner/sign-out`, { headers: { origin: WORKER, cookie: `__Host-nextap_owner_session=${token}` } });
    const second = await confirm("2", "Ben", 2);
    await expect.poll(() => requests.filter((body) => body.includes("done")).length, { timeout: 15_000 }).toBe(1);
    expect(calls.some((call) => call.includes(second))).toBe(true);
    await expect(page.getByText(/could not|not sent|try again/i)).toHaveCount(0);
    await shot(page, SPEC, "02-confirmed-by-request");
  } finally {
    await context.close().catch(() => undefined);
    await sink.close();
  }
});
