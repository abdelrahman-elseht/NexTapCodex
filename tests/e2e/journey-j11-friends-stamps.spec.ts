// Journey J11: friends in a group order get their stamps with the cashier's one Confirm, and each friend's own phone shows their stamp
// card with its film, also a phone that never ordered there (owner, 2026-12-27). Three phones at 390x844: a friend who shows a code, the guest who sends the order, and the cashier's red screen. In
// English and Arabic, from the red screen and from the opened order; a friend the cashier leaves out, a friend with no number and a café
// that stamps only who sends it hear nothing; more than nine friends; and a guest who orders alone sends and loads what they did before.
// A friend whose card the stamp fills shows the free item's QR, which the cashier's own scan reads and gives once (owner, 2026-12-28).
// The guests' camera is replaced by the code's own address (#gc=), which is what a phone camera opens, and the cashier's by a picture of the friend's screen. Excludes the rules of the stamps
// (tests/integration/phase1-loyalty-confirm.test.ts) and what only real phones show: locking, a lost network, vibration.
import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { armRing, counterApi, createLiveCafe, createStaff, deliverToCounter, lockCounterPhone, openCounterPhone, setLoyalty, signInCashier } from "./journey-cashier";
import { evidenceDir, isPhoneProject, MOBILE, republish, saveVideo, shot, uid, type Cafe } from "./journey-helpers";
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
async function guest(browser: Browser, cafe: Cafe, language: Language, name: string, phone: string, film = false) {
  const context = await browser.newContext({ viewport: MOBILE, hasTouch: true, isMobile: true, ...(film ? { recordVideo: { dir: evidenceDir(SPEC), size: { width: 780, height: 1688 } } } : {}) });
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
  return { context, page, asked, name, phone };
}

/** Shows the friend's code and leaves it on screen until the phone waits for its stamp, or as long again when it has none to wait for. */
async function showCode(page: Page, waiting = true) {
  let sockets = 0;
  page.on("websocket", (socket) => { if (socket.url().endsWith("/friend")) sockets += 1; });
  const waits = waiting ? page.waitForEvent("websocket", { predicate: (socket) => socket.url().endsWith("/friend"), timeout: 20_000 }) : null;
  await page.locator(".cart-group").click();
  await page.locator('.gc [data-gc="show"]').click();
  await expect(page.locator(".gc .gc-qr canvas")).toBeVisible({ timeout: 10_000 });
  const code = await page.evaluate(() => (window as unknown as { shownCode: string }).shownCode);
  expect(code).toContain("#gc=b");
  await waits;
  if (!waiting) {
    await page.waitForTimeout(6_000);
    expect(sockets, "nothing to wait for").toBe(0);
  }
  return code;
}

/** The same code as `count` other friends would show it: their own phone ids and numbers (the bytes are laid out in group-cart.js). */
function otherFriends(code: string, count: number): string[] {
  const [address, packed] = code.split("#gc=b") as [string, string];
  return Array.from({ length: count }, (_, index) => {
    const bytes = Buffer.from(packed, "base64url");
    bytes.writeUInt32BE(0x10000000 + index, 1);
    const digits = 10 + bytes[9]! + 1;
    expect(bytes[digits - 1], "a number of 11 digits").toBe(11);
    bytes.set([0x01, 0x12, 0x00, 0x00, (Math.floor(index / 10) << 4) | (index % 10), 0x1f], digits);
    return `${address}#gc=b${bytes.toString("base64url")}`;
  });
}

/** The sending phone opens the friend's code, as its camera app would, and the items join its cart. */
async function take(page: Page, code: string) {
  await page.goto("about:blank");
  await page.goto(code);
  await expect(page.locator(".gc [role=status].gc-ok")).toBeVisible({ timeout: 30_000 });
  await page.locator('.gc [data-gc="close"]').click();
  await expect(page.locator(".gc[open]")).toHaveCount(0);
}

/** Confirms the order. The name and number are typed again: the page a code opened keeps them only from an order sent before. */
async function send({ page, name, phone }: { page: Page; name: string; phone: string }, cafe: Cafe, table: string) {
  await page.locator("#table-number").fill(table);
  await page.locator("#cart-name").fill(name);
  await page.locator("#cart-phone").fill(phone);
  const order = page.waitForRequest((one) => one.method() === "POST" && new URL(one.url()).pathname === `/api/pager/${cafe.slug}`);
  await page.locator("#cart-summary .cart-confirm").click();
  const sent = await order, answer = await (await sent.response())!.json() as { orderId: string };
  return { id: answer.orderId, headers: await sent.allHeaders(), body: sent.postDataJSON() as { members?: unknown[] } };
}

async function cafeWithTill(browser: Browser, request: Parameters<typeof createStaff>[0], { language = "en", groupStamps = "members" }: { language?: Language; groupStamps?: "members" | "owner" } = {}) {
  const { cafe, sink } = await createLiveCafe(request, { name: `Friends Cafe ${uid()}`, menu: 4 });
  const staff = await createStaff(request, cafe);
  await setLoyalty(request, cafe, { groupStamps });
  await republish(request, cafe);   // the page says it stamps each friend from its next publish
  const lock = await lockCounterPhone(request, cafe, "Friends counter");
  const till = await openCounterPhone(browser, cafe, lock.token, { ring: true });
  await signInCashier(till.page, staff.cashierName, staff.cashierPin);
  await expect(till.page.getByTestId("cashier-bottom")).toBeVisible({ timeout: 15_000 });
  if (language === "ar") {
    await till.page.evaluate(() => localStorage.setItem("nextap.owner.locale", "ar"));
    await till.page.reload();
    await armRing(till.page);
    await expect(till.page.getByTestId("cashier-bottom")).toBeVisible({ timeout: 15_000 });
  }
  return { cafe, sink, till, counter: counterApi(request, cafe, lock.token) };
}
/** Stamps this number had before, given at the counter. */
async function stampsBefore(counter: ReturnType<typeof counterApi>, phone: string, count: number) {
  for (let stamp = 0; stamp < count; stamp += 1) {
    const given = await counter.post("/stamp", { phone, idempotencyKey: randomUUID() });
    expect(given.status, `stamp: ${given.text}`).toBeLessThan(300);
  }
}
let pushed = 0;
async function ring(page: Page, cafe: Cafe, sink: PushSink, orderId: string) {
  const push = (await waitForPushes(sink, ++pushed)).map((entry) => entry.payload).find((payload) => payload.o === orderId)!;
  await deliverToCounter(page, cafe, push);
  await armRing(page);
}

const WORDS = {
  en: { fresh: "New stamp!", last: "Your last stamp!", done: "Done", stamps: (n: number) => `${n} of 5 stamps`, kept: (n: number) => `Stamps: ${n} of 5`, code: "Show this code to the cashier", again: "Show my code", scan: "Scan free-item code", give: "Give Free coffee", sure: "Give it", given: "Free coffee given.", used: "already given", red: "and 1 friend", change: "Change", one: "1 more card" },
  ar: { fresh: "ختم جديد!", last: "آخر ختم!", done: "تم", stamps: (n: number) => `الأختام: ${n} من 5`, kept: (n: number) => `الأختام: ${n} من 5`, code: "اعرض هذا الكود على الكاشير", again: "اعرض الكود", scan: "امسح كود الهدية", give: "سلّم قهوة مجانية", sure: "سلّم", given: "تم تسليم قهوة مجانية.", used: "بالفعل", red: "وإلى صاحب واحد", change: "تغيير", one: "بطاقة إضافية واحدة" },
};
const film = (page: Page) => page.locator('[role="dialog"][data-at]');
/** The friend's phone plays the film of its own card, with no tap and no reload, and ends on its count. */
async function hears(page: Page, language: Language, stamps: number) {
  const words = WORDS[language], full = stamps === 5;
  await expect(film(page)).toHaveAttribute("aria-label", full ? words.last : words.fresh, { timeout: 20_000 });
  await expect(film(page)).toHaveAttribute("data-at", "done", { timeout: 20_000 });
  await expect(film(page)).toContainText(full ? words.code : words.stamps(stamps));
  await expect(page.locator(".gc[open]"), "the code's window is gone").toHaveCount(0);
}
/** The free item's one-time code this phone keeps, if any. */
const codeOf = (page: Page) => page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("nextap:stamps:")).map((key) => (JSON.parse(localStorage.getItem(key)!) as { code?: string }).code ?? null)[0] ?? null);
/** The cashier scans what the guest's phone shows: the camera's picture is that phone's screen, and the app's own reader reads it. */
async function scan(till: Page, screen: Page, language: Language) {
  const box = (await film(screen).locator(".stamp").boundingBox())!;
  const picture = (await screen.screenshot({ clip: { x: box.x, y: box.y + box.height - box.width, width: box.width, height: box.width } })).toString("base64");
  await till.evaluate(async (data) => {
    const image = new Image(), canvas = document.createElement("canvas");
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    canvas.width = canvas.height = 1080;
    const pen = canvas.getContext("2d")!;
    const draw = () => { pen.fillStyle = "#222"; pen.fillRect(0, 0, 1080, 1080); pen.drawImage(image, 140, 140, 800, 800); };
    draw();
    window.setInterval(draw, 100);
    navigator.mediaDevices.getUserMedia = async () => canvas.captureStream(10);
  }, picture);
  await till.getByTestId("nav-stamps").click();
  await till.getByRole("button", { name: WORDS[language].scan }).click();
}
/** A friend who is owed nothing: no film, and the code still on screen. */
async function hearsNothing(page: Page) {
  await page.waitForTimeout(3_000);
  await expect(film(page)).toHaveCount(0);
  await expect(page.locator(".gc[open] .gc-qr")).toBeVisible();
}
/** The cashier's Confirm as the server answered it. */
const answerOf = (page: Page, orderId: string) => page.waitForResponse((one) => one.url().endsWith(`/counter/orders/${orderId}`) && one.request().method() === "POST", { timeout: 20_000 }).then((one) => one.json());

for (const language of ["en", "ar"] as const) {
  test(`J11 one Confirm on the red screen stamps the friend too, whose own phone says so (${language})`, async ({ browser, request }) => {
    test.slow();
    pushed = 0;
    const { cafe, sink, till } = await cafeWithTill(browser, request, { language });
    const mona = await guest(browser, cafe, language, "Mona", number()), sara = await guest(browser, cafe, language, "Sara", number());
    try {
      const code = await showCode(mona.page);
      await shot(mona.page, SPEC, `${language}-1-friend-shows-code`);
      await take(sara.page, code);
      const order = await send(sara, cafe, "4");
      expect(order.body.members).toHaveLength(1);
      expect(order.headers["x-nextap-friends"]).toMatch(/^[0-9a-f]{8}\d{13}$/);

      await ring(till.page, cafe, sink, order.id);
      await expect(till.page.getByTestId("ring-order")).toContainText(WORDS[language].red, { timeout: 10_000 });
      await expect(till.page.getByTestId("ring-friends")).toHaveText(WORDS[language].change);
      const change = (await till.page.getByTestId("ring-friends").boundingBox())!;
      expect(change.height, "a finger's size").toBeGreaterThanOrEqual(44);
      const confirm = till.page.getByTestId("ring-confirm");
      await expect(confirm).toBeEnabled();
      await shot(till.page, SPEC, `${language}-2-red-screen`);
      await confirm.click();

      // held five seconds for Undo, then sent: this phone never ordered here, and it shows its first stamp within moments
      await hears(mona.page, language, 1);
      await expect(film(mona.page)).toHaveAttribute("dir", language === "ar" ? "rtl" : "ltr");
      await mona.page.waitForTimeout(500);
      await shot(mona.page, SPEC, `${language}-3-friend-new-card`);
      await film(mona.page).getByRole("button", { name: WORDS[language].done }).click();
      await expect(film(mona.page)).toHaveCount(0);
      // the card stays on this phone as after an order of its own: under the emptied cart, with its count
      await mona.page.evaluate(() => { for (const key of Object.keys(localStorage)) if (key.startsWith("nextap:cart:")) localStorage.removeItem(key); });
      await mona.page.reload();
      await tab(mona.page, 2).click();
      await expect(mona.page.locator("#cart-stamps")).toContainText(WORDS[language].kept(1), { timeout: 15_000 });
      await mona.page.locator("#cart-stamps").scrollIntoViewIfNeeded();
      await shot(mona.page, SPEC, `${language}-4-friend-keeps-card`);
      expect(await mona.page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("nextap:group:")))).toEqual([]);
      await expect(till.page.getByRole("alertdialog")).toBeHidden();
    } finally {
      for (const one of [mona, sara, till]) await one.context.close();
      await sink.close();
    }
  });
}

for (const language of ["en", "ar"] as const) {
  test(`J11 Confirm in the opened order: a friend with two stamps sees 3 of 5, and one with no number hears nothing (${language})`, async ({ browser, request }) => {
    test.slow();
    pushed = 0;
    const { cafe, sink, till, counter } = await cafeWithTill(browser, request, { language });
    const mona = await guest(browser, cafe, language, "Mona", number(), true), omar = await guest(browser, cafe, language, "Omar", ""), sara = await guest(browser, cafe, language, "Sara", number());
    try {
      await stampsBefore(counter, mona.phone, 2);
      await take(sara.page, await showCode(mona.page));
      await take(sara.page, await showCode(omar.page, false));
      const order = await send(sara, cafe, "7");
      expect(order.body.members, "only the friend who gave a number").toHaveLength(1);
      await ring(till.page, cafe, sink, order.id);
      await expect(till.page.getByTestId("ring-order")).toContainText(WORDS[language].red, { timeout: 10_000 });
      await till.page.waitForTimeout(500);
      await till.page.getByTestId("ring-friends").click();
      const open = till.page.getByTestId("open-order");
      await expect(open).toContainText(WORDS[language].one);
      await open.getByTestId("confirm-order").scrollIntoViewIfNeeded();
      await shot(till.page, SPEC, `${language}-5-opened-order`);
      const answered = answerOf(till.page, order.id);
      await open.getByTestId("confirm-order").click();
      expect(await answered).toMatchObject({ stamp: { ok: true, groupStamped: 1 } });
      await hears(mona.page, language, 3);
      await mona.page.waitForTimeout(500);
      await shot(mona.page, SPEC, `${language}-6-friend-3-of-5`);
      await hearsNothing(omar.page);
      await mona.page.waitForTimeout(1_000);
      await saveVideo(mona.page, SPEC, `${language}-film`);
    } finally {
      for (const one of [mona, omar, sara, till]) await one.context.close();
      await sink.close();
    }
  });
}

for (const language of ["en", "ar"] as const) {
  test(`J11 the stamp that fills a friend's card brings the free item's QR, which the cashier scans and gives once (${language})`, async ({ browser, request }) => {
    test.slow();
    pushed = 0;
    const words = WORDS[language], { cafe, sink, till, counter } = await cafeWithTill(browser, request, { language });
    const mona = await guest(browser, cafe, language, "Mona", number()), sara = await guest(browser, cafe, language, "Sara", number());
    try {
      await stampsBefore(counter, mona.phone, 4);
      await take(sara.page, await showCode(mona.page));
      const order = await send(sara, cafe, "2");
      await ring(till.page, cafe, sink, order.id);
      await expect(till.page.getByTestId("ring-confirm")).toBeEnabled({ timeout: 10_000 });
      await till.page.getByTestId("ring-confirm").click();
      await hears(mona.page, language, 5);
      await mona.page.waitForTimeout(500);
      await shot(mona.page, SPEC, `${language}-8-friend-full-card`);
      expect(await codeOf(sara.page), "the phone that ordered has no code of the friend's").toBeNull();

      await scan(till.page, mona.page, language);
      await till.page.getByRole("button", { name: words.give, exact: true }).click({ timeout: 30_000 });
      await shot(till.page, SPEC, `${language}-10-cashier-gives`);
      await till.page.getByRole("button", { name: words.sure, exact: true }).click();
      await expect(till.page.getByText(words.given)).toBeVisible({ timeout: 10_000 });
      // the same picture again gives nothing
      await till.page.getByTestId("nav-orders").click();
      await till.page.reload();
      await till.page.getByTestId("counter-tap-gate").click();
      await scan(till.page, mona.page, language);
      await expect(till.page.getByRole("alert").filter({ hasText: words.used })).toBeVisible({ timeout: 30_000 });
      await expect(till.page.getByRole("button", { name: words.give, exact: true })).toHaveCount(0);
      // and the friend's own phone stops offering it
      await film(mona.page).getByRole("button", { name: words.done }).click();
      await mona.page.evaluate(() => { for (const key of Object.keys(localStorage)) if (key.startsWith("nextap:cart:")) localStorage.removeItem(key); });
      await mona.page.reload();
      await tab(mona.page, 2).click();
      await expect(mona.page.locator("#cart-stamps")).toBeVisible({ timeout: 15_000 });
      await expect(mona.page.getByRole("button", { name: words.again })).toHaveCount(0, { timeout: 15_000 });
    } finally {
      for (const one of [mona, sara, till]) await one.context.close();
      await sink.close();
    }
  });
}

for (const taken of ["undone", "kept"] as const) {
  test(`J11 a friend can show the free item's code again until its stamp is taken back (${taken})`, async ({ browser, request }) => {
    test.slow();
    pushed = 0;
    const { cafe, sink, till, counter } = await cafeWithTill(browser, request);
    const mona = await guest(browser, cafe, "en", "Mona", number()), sara = await guest(browser, cafe, "en", "Sara", number());
    try {
      await stampsBefore(counter, mona.phone, 4);
      await take(sara.page, await showCode(mona.page));
      const order = await send(sara, cafe, "2");
      await ring(till.page, cafe, sink, order.id);
      await expect(till.page.getByTestId("ring-confirm")).toBeEnabled({ timeout: 10_000 });
      const answered = answerOf(till.page, order.id);
      await till.page.getByTestId("ring-confirm").click();
      const { stamp } = await answered as { stamp: { eventId: string } };
      await hears(mona.page, "en", 5);
      await film(mona.page).getByRole("button", { name: WORDS.en.done }).click();
      if (taken === "undone") expect((await counter.post(`/orders/${order.id}/undo-stamp`, { eventId: stamp.eventId })).status).toBe(200);
      await mona.page.evaluate(() => { for (const key of Object.keys(localStorage)) if (key.startsWith("nextap:cart:")) localStorage.removeItem(key); });
      await mona.page.reload();
      await tab(mona.page, 2).click();
      const again = mona.page.getByRole("button", { name: WORDS.en.again });
      if (taken === "undone") {
        await expect(mona.page.locator("#cart-stamps")).toContainText(WORDS.en.kept(4), { timeout: 15_000 });
        await expect(again).toHaveCount(0);
      } else {
        await again.click({ timeout: 15_000 });
        await expect(film(mona.page)).toContainText(WORDS.en.code, { timeout: 15_000 });
      }
    } finally {
      for (const one of [mona, sara, till]) await one.context.close();
      await sink.close();
    }
  });
}

test("J11 one Confirm stamps more than nine friends, and one whose card it fills gets the free item's code", async ({ browser, request }) => {
  test.setTimeout(300_000);
  pushed = 0;
  const { cafe, sink, till, counter } = await cafeWithTill(browser, request);
  const mona = await guest(browser, cafe, "en", "Mona", number()), sara = await guest(browser, cafe, "en", "Sara", number());
  try {
    await stampsBefore(counter, mona.phone, 4);
    const code = await showCode(mona.page);
    for (const one of [code, ...otherFriends(code, 10)]) await take(sara.page, one);
    const order = await send(sara, cafe, "8");
    expect(order.body.members).toHaveLength(11);
    await ring(till.page, cafe, sink, order.id);
    await expect(till.page.getByTestId("ring-order")).toContainText("and 11 friends", { timeout: 10_000 });
    await expect(till.page.getByTestId("ring-confirm")).toBeEnabled();
    await shot(till.page, SPEC, "en-7-eleven-friends");
    const answered = answerOf(till.page, order.id);
    await till.page.getByTestId("ring-confirm").click();
    expect(await answered).toMatchObject({ stamp: { ok: true, groupStamped: 11 } });
    await hears(mona.page, "en", 5);
    expect(await codeOf(mona.page)).toMatch(/^[A-Za-z0-9_-]{44}$/);
  } finally {
    for (const one of [mona, sara, till]) await one.context.close();
    await sink.close();
  }
});

test("J11 a café that stamps only who sends the order works as before, and the friend's phone waits for nothing", async ({ browser, request }) => {
  test.slow();
  pushed = 0;
  const { cafe, sink, till } = await cafeWithTill(browser, request, { groupStamps: "owner" });
  const mona = await guest(browser, cafe, "en", "Mona", number()), sara = await guest(browser, cafe, "en", "Sara", number());
  try {
    await take(sara.page, await showCode(mona.page, false));
    const order = await send(sara, cafe, "3");
    expect(order.headers["x-nextap-friends"]).toBeUndefined();
    expect(order.body.members).toBeUndefined();
    await ring(till.page, cafe, sink, order.id);
    await expect(till.page.getByTestId("ring-order")).toContainText("Also adds 1 stamp to", { timeout: 10_000 });
    await expect(till.page.getByTestId("ring-order")).not.toContainText("friend");
    await expect(till.page.getByTestId("ring-friends")).toHaveCount(0);
    const answered = answerOf(till.page, order.id);
    await till.page.getByTestId("ring-confirm").click();
    const answer = await answered as { stamp: { ok: boolean; groupStamped?: number } };
    expect(answer.stamp.ok).toBe(true);
    expect(answer.stamp.groupStamped ?? 0).toBe(0);
    await hearsNothing(mona.page);
  } finally {
    for (const one of [mona, sara, till]) await one.context.close();
    await sink.close();
  }
});

test("J11 the cashier lowers the count from the red screen, and the friend left out hears nothing", async ({ browser, request }) => {
  test.slow();
  pushed = 0;
  const { cafe, sink, till } = await cafeWithTill(browser, request);
  const mona = await guest(browser, cafe, "en", "Mona", number()), sara = await guest(browser, cafe, "en", "Sara", number());
  try {
    await take(sara.page, await showCode(mona.page));
    const order = await send(sara, cafe, "5");
    await ring(till.page, cafe, sink, order.id);
    await till.page.waitForTimeout(500);
    await till.page.getByTestId("ring-friends").click();
    const open = till.page.getByTestId("open-order");
    await expect(open).toContainText("Confirm stamps their cards too. Lower the number if someone isn't at the table.");
    await expect(open).toContainText("and 1 friend");
    await open.getByRole("button", { name: "Fewer" }).click();
    await expect(open).toContainText("0 more cards");
    await expect(open).not.toContainText("friend");
    await shot(till.page, SPEC, "en-9-lowered");
    const answered = answerOf(till.page, order.id);
    await open.getByTestId("confirm-order").click();
    expect(await answered).toMatchObject({ stamp: { ok: true, groupStamped: 0 } });
    await hearsNothing(mona.page);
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
    const order = await send(alone, cafe, "6");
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
