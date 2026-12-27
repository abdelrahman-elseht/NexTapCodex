// Journey J11: friends in a group order get their stamps with the cashier's one Confirm, and each friend's own phone says so (owner,
// 2026-12-27). Three phones at 390x844: a friend who shows a code, the guest who sends the order, and the cashier's red screen. In
// English and Arabic; a friend the cashier leaves out hears nothing; and a guest who orders alone sends and loads what they did before.
// The camera is replaced by the code's own address (#gc=), which is what a phone camera opens. Excludes the rules of the stamps
// (tests/integration/phase1-loyalty-confirm.test.ts) and what only real phones show: locking, a lost network, vibration.
import { expect, test, type Browser, type Page } from "@playwright/test";
import { armRing, createLiveCafe, createStaff, deliverToCounter, lockCounterPhone, openCounterPhone, setLoyalty, signInCashier } from "./journey-cashier";
import { evidenceDir, isPhoneProject, MOBILE, republish, shot, uid, type Cafe } from "./journey-helpers";
import { addItem, openGuest, tab } from "./journey-guest";
import { waitForPushes, type PushSink } from "./journey-push";

const SPEC = "journey-j11-friends-stamps";
test.use({ viewport: MOBILE, reducedMotion: "no-preference" });
test.beforeEach(() => { test.skip(!isPhoneProject(test.info()), "Journeys run once on the 390x844 phone project."); });
test.beforeAll(() => { evidenceDir(SPEC); });

type Language = "en" | "ar";
const ITEM: Record<Language, string> = { en: "Flat white", ar: "" };
const number = () => `0115${String(Math.floor(Math.random() * 9_000_000) + 1_000_000)}`;

/** A guest's phone on the café's page, with one item in the cart and their name and number typed. */
async function guest(browser: Browser, cafe: Cafe, language: Language, name: string, phone: string) {
  const context = await browser.newContext({ viewport: MOBILE, hasTouch: true, isMobile: true });
  // the address the QR carries, read where the page draws it
  await context.addInitScript(() => {
    let kept: { mountGoldQrSwarm(canvas: unknown, options: { value: string }): unknown } | undefined;
    Object.defineProperty(window, "GoldQrSwarm", { configurable: true, get: () => kept, set: (real: NonNullable<typeof kept>) => {
      kept = { ...real, mountGoldQrSwarm: (canvas, options) => { (window as unknown as { shownCode: string }).shownCode = options.value; return real.mountGoldQrSwarm(canvas, options); } };
    } });
  });
  const page = await context.newPage();
  const asked: string[] = [];
  page.on("request", (one) => asked.push(new URL(one.url()).pathname));
  await openGuest(page, cafe.slug, language);
  if (ITEM[language]) await addItem(page, ITEM[language]);
  else {
    await tab(page, 1).click();
    await page.locator(".product").first().click();
    await page.locator("dialog.sheet-dialog[open]").waitFor({ timeout: 10_000 });
    await page.locator("#add-cart").click();
    await page.locator("#sheet-close").click();
    await expect(page.locator("dialog.sheet-dialog[open]")).toHaveCount(0, { timeout: 10_000 });
  }
  await tab(page, 2).click();
  await page.locator("#cart-name").fill(name);
  await page.locator("#cart-phone").fill(phone);
  return { context, page, asked };
}

/** Shows the friend's code and leaves it on screen until the phone waits for its stamp. */
async function showCode(page: Page) {
  const waits = page.waitForEvent("websocket", { predicate: (socket) => socket.url().endsWith("/friend"), timeout: 20_000 });
  await page.locator(".cart-group").click();
  await page.locator('.gc [data-gc="show"]').click();
  await expect(page.locator(".gc .gc-qr canvas")).toBeVisible({ timeout: 10_000 });
  const code = await page.evaluate(() => (window as unknown as { shownCode: string }).shownCode);
  expect(code).toContain("#gc=b");
  await waits;
  return code;
}

/** The sending phone opens the friend's code, as its camera app would, and the items join its cart. */
async function take(page: Page, code: string) {
  await page.goto("about:blank");
  await page.goto(code);
  await expect(page.locator(".gc [role=status].gc-ok")).toBeVisible({ timeout: 30_000 });
  await page.locator('.gc [data-gc="close"]').click();
  await expect(page.locator(".gc[open]")).toHaveCount(0);
}

async function send(page: Page, cafe: Cafe, table: string) {
  await page.locator("#table-number").fill(table);
  const order = page.waitForRequest((one) => one.method() === "POST" && new URL(one.url()).pathname === `/api/pager/${cafe.slug}`);
  await page.locator("#cart-summary .cart-confirm").click();
  const sent = await order, answer = await (await sent.response())!.json() as { orderId: string };
  return { id: answer.orderId, headers: await sent.allHeaders(), body: sent.postDataJSON() as { members?: unknown[] } };
}

async function cafeWithTill(browser: Browser, request: Parameters<typeof createStaff>[0]) {
  const { cafe, sink } = await createLiveCafe(request, { name: `Friends Cafe ${uid()}`, menu: 4 });
  const staff = await createStaff(request, cafe);
  await setLoyalty(request, cafe, { groupStamps: "members" });
  await republish(request, cafe);   // the page says it stamps each friend from its next publish
  const lock = await lockCounterPhone(request, cafe, "Friends counter");
  const till = await openCounterPhone(browser, cafe, lock.token, { ring: true });
  await signInCashier(till.page, staff.cashierName, staff.cashierPin);
  await expect(till.page.getByTestId("cashier-bottom")).toBeVisible({ timeout: 15_000 });
  return { cafe, sink, till };
}
let pushed = 0;
async function ring(page: Page, cafe: Cafe, sink: PushSink, orderId: string) {
  const push = (await waitForPushes(sink, ++pushed)).map((entry) => entry.payload).find((payload) => payload.o === orderId)!;
  await deliverToCounter(page, cafe, push);
  await armRing(page);
}

const WORDS = { en: { title: "You got your stamp", ask: "ask the cashier" }, ar: { title: "حصلت على ختمك", ask: "اسأل الكاشير" } };

for (const language of ["en", "ar"] as const) {
  test(`J11 one Confirm on the red screen stamps the friend too, whose own phone says so (${language})`, async ({ browser, request }) => {
    test.slow();
    pushed = 0;
    const { cafe, sink, till } = await cafeWithTill(browser, request);
    const mona = await guest(browser, cafe, language, "Mona", number()), sara = await guest(browser, cafe, language, "Sara", number());
    try {
      const code = await showCode(mona.page);
      await shot(mona.page, SPEC, `${language}-1-friend-shows-code`);
      await take(sara.page, code);
      const order = await send(sara.page, cafe, "4");
      expect(order.body.members).toHaveLength(1);
      expect(order.headers["x-nextap-friends"]).toMatch(/^[0-9a-f]{8}\d{13}$/);

      await ring(till.page, cafe, sink, order.id);
      await expect(till.page.getByTestId("ring-order")).toContainText("and 1 friend", { timeout: 10_000 });
      const change = (await till.page.getByTestId("ring-friends").boundingBox())!;
      expect(change.height, "a finger's size").toBeGreaterThanOrEqual(44);
      await shot(till.page, SPEC, `${language}-2-red-screen`);
      const confirm = till.page.getByTestId("ring-confirm");
      await expect(confirm).toBeEnabled();
      await confirm.click();

      // held five seconds for Undo, then sent: the friend hears within moments, with no tap and no reload
      const news = mona.page.locator(".gc[open]");
      await expect(news).toContainText(WORDS[language].title, { timeout: 20_000 });
      await expect(news).toContainText(WORDS[language].ask);
      await expect(news).not.toContainText(/0115|Mona|\d+ (of|من) \d+/);
      expect(await mona.page.evaluate(() => getComputedStyle(document.documentElement).direction)).toBe(language === "ar" ? "rtl" : "ltr");
      expect(await mona.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await mona.page.waitForTimeout(700);
      await shot(mona.page, SPEC, `${language}-3-friend-hears`);
      await news.locator('[data-gc="close"]').click();
      await expect(news).toHaveCount(0);
      expect(await mona.page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("nextap:group:")))).toEqual([]);
      await expect(till.page.getByRole("alertdialog")).toBeHidden();
    } finally {
      for (const one of [mona, sara, till]) await one.context.close();
      await sink.close();
    }
  });
}

test("J11 the cashier lowers the count from the red screen, and the friend left out hears nothing", async ({ browser, request }) => {
  test.slow();
  pushed = 0;
  const { cafe, sink, till } = await cafeWithTill(browser, request);
  const mona = await guest(browser, cafe, "en", "Mona", number()), sara = await guest(browser, cafe, "en", "Sara", number());
  try {
    await take(sara.page, await showCode(mona.page));
    const order = await send(sara.page, cafe, "5");
    await ring(till.page, cafe, sink, order.id);
    await till.page.waitForTimeout(500);
    await till.page.getByTestId("ring-friends").click();
    const open = till.page.getByTestId("open-order");
    await expect(open).toContainText("Confirm stamps their cards too. Lower the number if someone isn't at the table.");
    await expect(open).toContainText("and 1 friend");
    await open.getByRole("button", { name: "Fewer" }).click();
    await expect(open).toContainText("0 more cards");
    await expect(open).not.toContainText("friend");
    await shot(till.page, SPEC, "4-lowered");
    const answered = till.page.waitForResponse((one) => one.url().endsWith(`/counter/orders/${order.id}`) && one.request().method() === "POST", { timeout: 20_000 });
    await open.getByTestId("confirm-order").click();
    expect(await (await answered).json()).toMatchObject({ stamp: { ok: true, groupStamped: 0 } });
    await mona.page.waitForTimeout(3_000);
    await expect(mona.page.locator(".gc[open]")).not.toContainText("You got your stamp");
  } finally {
    for (const one of [mona, sara, till]) await one.context.close();
    await sink.close();
  }
});

test("J11 a guest who orders alone sends and loads nothing new", async ({ browser, request }) => {
  test.slow();
  pushed = 0;
  const { cafe, sink, till } = await cafeWithTill(browser, request);
  const alone = await guest(browser, cafe, "en", "Sara", number());
  try {
    let sockets = 0;
    alone.page.on("websocket", (socket) => { if (socket.url().endsWith("/friend")) sockets += 1; });
    const order = await send(alone.page, cafe, "6");
    expect(order.headers["x-nextap-friends"]).toBeUndefined();
    expect(order.body.members).toBeUndefined();
    await ring(till.page, cafe, sink, order.id);
    await expect(till.page.getByTestId("ring-order")).toContainText("Also adds 1 stamp to");
    await expect(till.page.getByTestId("ring-friends")).toHaveCount(0);
    await alone.page.reload();
    await alone.page.waitForTimeout(3_000);
    expect(sockets).toBe(0);
    expect(alone.asked.filter((path) => /group-after|\/friend$/.test(path))).toEqual([]);
  } finally {
    for (const one of [alone, till]) await one.context.close();
    await sink.close();
  }
});
