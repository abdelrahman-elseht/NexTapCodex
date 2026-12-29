// Journey J12: the states of a guest's order in the new cart (owner, Dec 28), through the real Worker. A delivery the cashier app confirms,
// with its Pay button, "on its way", "I got it" and the thanks; a pickup booked for a time, on the cashier's Later tab, whose reminder comes
// from the page's own alarm; the owner's choice of WhatsApp instead; and a loyalty gift the guest uses on the bill. The words and the look
// of each state are in tests/unit/site-order-card.test.ts; the times in site-cart-time.test.ts.
import { expect, test, type Browser, type Page } from "@playwright/test";
import { counterApi, createLiveCafe, createStaff, lockCounterPhone, openCounterPhone, setLoyalty, signInCashier } from "./journey-cashier";
import { evidenceDir, isPhoneProject, MOBILE, ownerApi, record, republish, shot, uid } from "./journey-helpers";
import { addItem, chooseMode, fillWho, interceptWhatsApp, openGuest, stampText, tab } from "./journey-guest";
import { waitForPushes } from "./journey-push";

const SPEC = "journey-j12-cart-states";

test.use({ viewport: MOBILE });
test.beforeEach(() => { test.skip(!isPhoneProject(test.info()), "Journeys run once on the 390x844 phone project."); });
test.beforeAll(() => { evidenceDir(SPEC); });

const VODAFONE = { payments: [{ src: "/profile-assets/site/assets/icon-vodafone.svg", alt: "Vodafone Cash" }], vodafoneCash: { number: "01012345678" } };
const orders = (page: Page) => page.locator("#cart-orders");
const send = (page: Page) => page.locator("#cart-summary .cart-confirm");
/** The bill's total, from its rolling digits. */
const billTotal = async (page: Page) => Number(await page.locator("#cart-summary .cart-sum-total flow-number").getAttribute("value"));
/** What each person of a group pays on the bill, from the rolling amounts: { sub, total }; a person with no fees has a total alone. */
const pays = (page: Page) => page.locator("#cart-items [data-pay]").evaluateAll((all) => all.map((el) => {
  const [total, sub] = [...el.querySelectorAll("flow-number")].map((one) => Number(one.getAttribute("value"))).reverse();
  return { sub: sub ?? NaN, total: total ?? NaN };
}));
const money = (text: string) => Number(/(\d[\d,]*\.\d\d)/.exec(text)?.[1]?.replace(/,/g, "") ?? NaN);

/** Every amount under these parts of the bill rolls to its new value on the tap: the same numbers stay, none is drawn anew. */
async function rolls(page: Page, tap: () => Promise<void>, parts: string[]) {
  const flows = page.locator(parts.map((part) => `[${part}] flow-number`).join(", "));
  await flows.evaluateAll((all) => { all.forEach((one) => one.setAttribute("data-was", one.getAttribute("value")!)); });
  await tap();
  const after = () => flows.evaluateAll((all) => all.map((one) => `${one.hasAttribute("data-was") ? "kept" : "new"}${one.getAttribute("data-was") === one.getAttribute("value") ? "" : ", changed"}`));
  await expect.poll(after).toContain("kept, changed");
  expect((await after()).filter((one) => one.startsWith("new")), "drawn anew").toEqual([]);
}

async function delivery(page: Page) {
  await chooseMode(page, 1);
  await page.locator("#cart-address").fill("12 Abu El Feda Street, Zamalek");
  await page.locator("#cart-building").fill("Floor 2, apartment 4");
  await page.locator("#cart-name").fill("Mona");
  await page.locator("#cart-phone").fill("01155500123");
}
const closeReceipt = async (page: Page) => {
  await page.locator(".cf-overlay").waitFor({ timeout: 15_000 });
  await page.locator(".cf-done").click();
  await expect(page.locator(".cf-overlay")).toHaveCount(0, { timeout: 10_000 });
};

/** Another phone whose codes the test reads: code() fills a cart, a name and maybe a number there, and gives the address its QR carries. */
async function friendsPhone(browser: Browser, cafe: { slug: string }) {
  const context = await browser.newContext({ viewport: MOBILE });
  await context.addInitScript(() => {
    type Swarm = { mountGoldQrSwarm(canvas: HTMLCanvasElement, options: { value: string }): unknown };
    let kept: Swarm | undefined;
    Object.defineProperty(window, "GoldQrSwarm", { configurable: true, get: () => kept, set: (real: Swarm) => {
      kept = { ...real, mountGoldQrSwarm: (canvas, options) => { canvas.dataset.code = options.value; return real.mountGoldQrSwarm(canvas, options); } };
    } });
  });
  const page = await context.newPage();
  // the code on the screen: an earlier code's sharp copy can still be drawn off the page after a new one shows
  const shown = async () => (await page.locator(".gc .gc-qr canvas").getAttribute("data-code")) ?? "";
  // same: the friend from before, sending again with what this adds; a new friend starts from an empty phone
  const code = async (items: string[], name: string, phone?: string, same = false) => {
    await openGuest(page, cafe.slug);
    if (!same) await page.evaluate(() => { localStorage.clear(); });
    await page.reload();
    for (const item of items) await addItem(page, item, 1);
    await tab(page, 2).click();
    await fillWho(page, name);
    await page.locator(".cart-group").click();
    await page.locator('.gc [data-gc="show"]').click();
    await expect(page.locator(".gc .gc-qr canvas")).toBeVisible({ timeout: 15_000 });
    // the window with the code asks for a number, also in a café without loyalty, and says that it goes along
    const number = page.locator('.gc input[type="tel"]');
    await expect(number).toBeVisible();
    if (phone) {
      const before = await shown();
      await number.fill(phone);
      await number.blur();
      await expect.poll(shown, "the code is drawn again with the number in it").not.toBe(before);
      await expect(number).toHaveValue(phone);
      await expect(page.locator(".gc .gc-qr canvas")).toBeVisible({ timeout: 15_000 });
    }
    return shown();
  };
  return { context, page, code };
}
/** The phone that orders opens a friend's code, as its camera app would. */
async function takeCode(page: Page, address: string) {
  await page.goto("about:blank");
  await page.goto(address);
  await expect(page.locator(".gc [role=status].gc-ok")).toBeVisible({ timeout: 30_000 });
  await page.locator('.gc [data-gc="close"]').click();
  await tab(page, 2).click();
}

test("J12 a delivery is confirmed in the cashier app: Sent, Confirmed with one Pay button, on its way, I got it", async ({ page, request, context }) => {
  test.setTimeout(150_000);
  const { cafe, sink } = await createLiveCafe(request, { name: `Delivery Cafe ${uid()}`, profile: VODAFONE });
  try {
    const staff = await createStaff(request, cafe);
    const lock = await lockCounterPhone(request, cafe);
    const counter = counterApi(request, cafe, lock.token);
    expect((await counter.post("/sign-in", { cashierId: staff.cashierId, pin: staff.cashierPin })).status).toBeLessThan(300);
    const whatsapp = await interceptWhatsApp(context);
    await openGuest(page, cafe.slug);
    await addItem(page, "Flat white", 1);
    await tab(page, 2).click();
    const onSite = await billTotal(page);
    await delivery(page);
    await expect(send(page)).toHaveText("Send order");
    await expect.poll(() => billTotal(page), "the bill follows a frame after the order type").not.toBe(onSite);
    const total = await billTotal(page);
    await shot(page, SPEC, "01-delivery-cart");
    await send(page).click();
    await page.locator(".cf-overlay").waitFor({ timeout: 15_000 });
    await expect.poll(() => stampText(page), { timeout: 15_000 }).toBe("Sent");
    await closeReceipt(page);
    await expect(orders(page)).toContainText("Waiting for confirmation");
    await expect(orders(page).locator(".oc-steps li")).toHaveText(["Sent", "Confirmed", "On its way"]);
    await shot(page, SPEC, "02-waiting");

    // the cashier's phone hears of it once, and the guest's WhatsApp never opens
    const pushed = (await waitForPushes(sink, 1))[0]!.payload as { o: string; m?: string; ad?: string; pr?: { t: number } };
    expect(pushed).toMatchObject({ m: "delivery", ad: expect.stringContaining("Abu El Feda") });
    expect(pushed.pr?.t).toBe(Math.round(total * 100));
    expect((await counter.post(`/orders/${pushed.o}`, { action: "done" })).status).toBeLessThan(300);
    const pay = orders(page).locator('.so-btn[data-oc="pay"]');
    await expect(pay).toContainText(`Pay ${total.toFixed(2)}`, { timeout: 15_000 });
    await shot(page, SPEC, "03-confirmed");
    await pay.click();
    await expect(orders(page).locator(".oc-pay")).toContainText("Vodafone Cash");
    await shot(page, SPEC, "04-pay-open");
    await orders(page).locator(".oc-back").click();
    await expect(pay).toBeVisible();

    expect((await counter.post(`/orders/${pushed.o}`, { action: "ready" })).status).toBeLessThan(300);
    await expect(orders(page)).toContainText("Your order is on its way", { timeout: 15_000 });
    await shot(page, SPEC, "05-on-its-way");
    await orders(page).locator('[data-got="1"]').first().click();
    await expect(orders(page).locator(".oc-thanks")).toContainText("Enjoy, Mona", { timeout: 15_000 });
    await expect(orders(page).locator('.oc-thanks [data-oc="rate"]')).toHaveText("Review us on Google");
    await shot(page, SPEC, "06-thanks");
    // asked once: after No, thanks it is gone, also after a reload
    await orders(page).locator('.oc-thanks [data-oc="nope"]').click();
    await expect(page.locator('[data-oc="rate"]')).toHaveCount(0);
    await page.reload();
    await tab(page, 2).click();
    await expect(page.locator('[data-oc="rate"]')).toHaveCount(0);
    expect(whatsapp.urls).toEqual([]);
    expect(sink.received.length).toBe(1);
  } finally {
    await sink.close();
  }
});

test("J12 a pickup for a chosen time waits on the Later tab, and Time to start comes from the page's own alarm", async ({ page, browser, request }) => {
  test.setTimeout(300_000);
  const { cafe, sink } = await createLiveCafe(request, { name: `Later Cafe ${uid()}`, menu: 4 });
  try {
    const staff = await createStaff(request, cafe);
    const lock = await lockCounterPhone(request, cafe);
    const { context, page: cashier } = await openCounterPhone(browser, cafe, lock.token, { ring: true });
    await signInCashier(cashier, staff.cashierName, staff.cashierPin);
    await expect(cashier.getByTestId("cashier-bottom")).toBeVisible({ timeout: 15_000 });

    await openGuest(page, cafe.slug);
    await addItem(page, "Flat white", 1);
    await chooseMode(page, 2);
    await page.locator("#cart-name").fill("Omar");
    await page.locator("#cart-phone").fill("01155500124");
    // as soon as possible until the guest asks for another time
    await expect(page.locator("#cart-details [data-when]")).toHaveText("As soon as possible");
    await expect(send(page)).toHaveText("Send order");
    await page.locator('[data-change="when"]').click();
    const sheet = page.locator("dialog.ct[open]");
    await sheet.getByRole("button", { name: "Choose a time" }).click();
    await expect(sheet.locator(".ct-s .ct-c").first()).toBeVisible();
    await shot(page, SPEC, "07-time-slots");
    // 17 minutes on, by the café's clock: preparation is 15, so staff start in about two
    const at = new Date(Date.now() + 17 * 60_000).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Cairo" });
    await sheet.locator("#ct-i").fill(at);
    await sheet.locator("[data-ok]").click();
    await expect(page.locator("#cart-details [data-when]")).not.toHaveText("As soon as possible");
    await expect(send(page)).toHaveText("Book order");
    await shot(page, SPEC, "08-booked-cart");
    await send(page).click();
    await closeReceipt(page);
    await expect(cashier.getByRole("alertdialog").or(cashier.getByTestId("made-order"))).toBeVisible({ timeout: 20_000 }).catch(() => undefined);
    const id = ((await waitForPushes(sink, 1))[0]!.payload as { o: string }).o;
    const counter = counterApi(request, cafe, lock.token);
    expect((await counter.post(`/orders/${id}`, { action: "done" })).status).toBeLessThan(300);
    await expect(orders(page)).toContainText("Booked for", { timeout: 15_000 });
    await expect(orders(page)).toContainText("We start at about");
    const [hour, minute] = at.split(":").map(Number);
    await expect(orders(page), "the same clock as the cart's own words").toContainText(`${hour! % 12 || 12}:${String(minute).padStart(2, "0")} ${hour! < 12 ? "AM" : "PM"}`);
    await shot(page, SPEC, "09-booked");
    const listed = await counter.get<{ orders: Array<{ id: string }> }>("/orders/later");
    expect(listed.json.orders.map((order) => order.id)).toEqual([id]);
    await cashier.waitForTimeout(1500);
    await shot(cashier, SPEC, "10-cashier-booked");

    // the alarm of the page's order book: the card on the cashier's screen, and a push to every phone that rings
    const card = cashier.getByTestId("start-card");
    await expect(card).toBeVisible({ timeout: 180_000 });
    await expect(card).toContainText("Time to start");
    await expect(card).toContainText("Omar");
    expect((await waitForPushes(sink, 2)).length).toBeGreaterThanOrEqual(2);
    await shot(cashier, SPEC, "11-time-to-start");
    await cashier.getByTestId("start-making").click();
    await expect(card).toHaveCount(0, { timeout: 10_000 });
    // the guest's minutes start now
    await expect(orders(page)).not.toContainText("Booked for", { timeout: 15_000 });
    await shot(page, SPEC, "12-being-made");
    await context.close();
  } finally {
    await sink.close();
  }
});

test("J12 a cart line swiped far enough goes, and the last one takes the bill with it", async ({ page, request }) => {
  test.slow();
  const { cafe, sink } = await createLiveCafe(request, { name: `Swipe Cafe ${uid()}`, menu: 4 });
  try {
    await openGuest(page, cafe.slug);
    await addItem(page, "Espresso", 1);
    await addItem(page, "Flat white", 1);
    await tab(page, 2).click();
    const lines = page.locator("#cart-items .cart-item");
    await expect(lines).toHaveCount(2);
    await page.waitForFunction(() => Boolean((window as never as { SiteCartRows?: unknown }).SiteCartRows));
    const box = (await lines.first().locator(".cart-name").boundingBox())!, y = box.y + box.height / 2;
    await page.mouse.move(340, y);
    await page.mouse.down();
    for (let x = 340; x > 60; x -= 20) await page.mouse.move(x, y);
    // the line closes smoothly, so the ones under it move up with it, and with the last one the whole bill fades, its note too
    const moves = () => page.evaluate(() => (window as never as { moved: string[] }).moved.splice(0));
    await page.evaluate(() => { const moved: string[] = (window as never as { moved: string[] }).moved = []; document.addEventListener("transitionrun", (e) => { const el = e.target as HTMLElement; moved.push(`${el.id || el.classList[0]} ${e.propertyName}`); }); });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.mouse.up();
    await expect(lines).toHaveCount(1);
    expect(await moves()).toEqual(expect.arrayContaining(["cart-item height", "cart-item opacity"]));
    await expect(lines.first()).toContainText("Flat white");
    await lines.first().locator('[data-step="-1"]').click();
    await expect(page.locator("#cart-heading")).toHaveText("Your cart is empty");
    expect(await moves()).toEqual(expect.arrayContaining(["cart-item height", "cart-receive opacity", "cart-note opacity", "bill-stub opacity"]));
    await expect(send(page)).toBeHidden();
  } finally {
    await sink.close();
  }
});

test("J12 the note stands under the items, and a friend's number beside their name on the phone that sends the order", async ({ page, browser, request }) => {
  test.slow();
  const { cafe, sink } = await createLiveCafe(request, { name: `Friends Cafe ${uid()}`, menu: 4 });
  const { context: other, page: friend, code } = await friendsPhone(browser, cafe);
  try {
    const mona = await code(["Espresso"], "Mona", "01155500123");
    await shot(friend, SPEC, "10-friend-code");
    await expect(friend.locator(".gc label")).toContainText("Your number goes with your items");
    const ali = await code(["Flat white"], "Ali");

    await openGuest(page, cafe.slug);
    await addItem(page, "Cappuccino", 1);
    for (const address of [mona, ali]) await takeCode(page, address);
    const who = page.locator(".cart-from > b");
    await expect(who).toHaveCount(3);
    await expect(who.nth(0)).toHaveText("You");
    const tel = page.locator('.cart-from a[href="tel:01155500123"]');
    await expect(tel).toHaveText("01155500123");
    await expect(page.locator(".cart-from a"), "Ali gave no number, so only the name shows").toHaveCount(1);
    // smaller and softer than the item names, in a font and weight the page already has
    const font = (l: typeof tel) => l.evaluate((el) => { const c = getComputedStyle(el); return [c.fontFamily.split(",")[0], c.fontWeight, parseFloat(c.fontSize)] as const; });
    expect(await font(tel)).toEqual(await font(page.locator(".cart-desc").first()));
    expect((await font(tel))[2]).toBeLessThan((await font(page.locator(".cart-name").first()))[2]);

    const note = page.locator("#cart-note-text");
    await expect(note).toBeVisible();
    const top = async (selector: string) => (await page.locator(selector).last().boundingBox())!.y;
    expect(await top(".cart-item")).toBeLessThan(await top("#cart-note"));
    expect(await top("#cart-note")).toBeLessThan(await top(".cart-sum-total"));
    await page.locator("#cart-note svg").click();
    await expect(note, "the pencil opens the note as its words do").toBeFocused();
    await note.fill("No sugar please");
    await note.blur();
    await shot(page, SPEC, "11-friends-numbers");
  } finally {
    await other.close();
    await sink.close();
  }
});

test("J12 friends who chose the same item each see their own and what they pay, and the café gets one line of it", async ({ page, browser, request }) => {
  test.slow();
  const { cafe, sink } = await createLiveCafe(request, { name: `Split Cafe ${uid()}`, menu: 4 });
  const friends = await friendsPhone(browser, cafe);
  const lines = page.locator("#cart-items .cart-item");
  // "Mona: 1 Espresso, 2 Cappuccino", from the headings and the lines under each
  const people = () => page.locator("#cart-items").evaluate((list) => {
    const out: string[] = [];
    for (const el of list.children) {
      if (el.matches(".cart-from:not([data-gift])")) out.push(`${el.querySelector("bdi")!.textContent}:`);
      else if (el.matches(".cart-item")) out[out.length - 1] += ` ${el.querySelector(".cart-qty-num flow-number")!.getAttribute("value")} ${el.querySelector(".cart-name")!.textContent}`;
    }
    return out;
  });
  const addsUp = () => expect.poll(async () => Math.round((await pays(page)).reduce((sum, one) => sum + one.total, 0) * 100) - Math.round(await billTotal(page) * 100), "what they pay adds up to the bill").toBe(0);
  try {
    const mona = await friends.code(["Cappuccino", "Espresso"], "Mona", "01155500123"), more = await friends.code(["Flat white"], "Mona", undefined, true);
    const ali = await friends.code(["Cappuccino"], "Ali");
    await openGuest(page, cafe.slug);
    await addItem(page, "Cappuccino", 1);
    await tab(page, 2).click();
    await expect(page.locator(".cart-from"), "alone there is no split").toHaveCount(0);
    for (const address of [mona, ali]) await takeCode(page, address);
    await expect.poll(people).toEqual(["You: 1 Cappuccino", "Mona: 1 Cappuccino 1 Espresso", "Ali: 1 Cappuccino"]);
    await addsUp();
    const [you, her, him] = await pays(page);
    expect(you).toEqual(him);
    expect(you!.sub, "the item's price").toBe(60);
    expect(you!.total, "with service and tax").toBeGreaterThan(60);
    expect(her!.sub).toBe(105);
    await shot(page, SPEC, "17-split");

    // a change on a person's line is theirs only
    await rolls(page, () => lines.nth(1).locator('[data-step="1"]').click(), ["data-pay", "data-deals"]);
    await expect.poll(people).toEqual(["You: 1 Cappuccino", "Mona: 2 Cappuccino 1 Espresso", "Ali: 1 Cappuccino"]);
    await lines.nth(3).locator("[data-step][data-remove]").click();
    await expect.poll(people).toEqual(["You: 1 Cappuccino", "Mona: 2 Cappuccino 1 Espresso"]);
    await lines.nth(0).locator("[data-edit]").click();
    await page.locator("dialog.sheet-dialog[open] #qty-plus").click();
    await page.locator("#add-cart").click();
    await expect.poll(people).toEqual(["You: 2 Cappuccino", "Mona: 2 Cappuccino 1 Espresso"]);
    await addsUp();
    // Mona sends again: her new list takes the place of her old one, and nobody else's
    await takeCode(page, more);
    await expect.poll(people).toEqual(["You: 2 Cappuccino", "Mona: 1 Cappuccino 1 Espresso 1 Flat white"]);
    await addsUp();
    await page.reload();
    await tab(page, 2).click();
    await expect.poll(people, "kept through a reload").toEqual(["You: 2 Cappuccino", "Mona: 1 Cappuccino 1 Espresso 1 Flat white"]);

    // the café gets the usual order: one line of 3, the usual total
    const total = await billTotal(page);
    await page.locator("#table-number").fill("5");
    await page.locator("#cart-name").fill("Nour");
    const sent = page.waitForRequest((one) => one.method() === "POST" && one.url().includes("/api/pager/"));
    await send(page).click();
    const body = (await sent).postDataJSON() as { items: { productId: string; quantity: number }[]; expectTotalMinor: number };
    expect(body.items.map((item) => item.quantity).sort()).toEqual([1, 1, 3]);
    expect(body.expectTotalMinor).toBe(Math.round(total * 100));
    await page.locator(".cf-overlay").waitFor({ timeout: 15_000 });
    expect(money(await page.locator(".cf-total").first().innerText())).toBe(total);
    await expect.poll(() => stampText(page), { timeout: 15_000 }).toBe("Sent");
  } finally {
    await friends.context.close();
    await sink.close();
  }
});

test("J12 an owner who chose WhatsApp gets deliveries there with the count, and no staff phone rings too", async ({ page, request, context }) => {
  test.setTimeout(150_000);
  const { cafe, sink } = await createLiveCafe(request, { name: `WhatsApp Cafe ${uid()}` });
  try {
    const owner = ownerApi(request, cafe);
    const now = await owner.get<{ draftRevision: number; orderModes: string[]; orderRemote: Record<string, unknown> }>("/order-modes");
    expect(now.json.orderRemote).toEqual({ via: "app", days: 7, trip: 15 });
    expect((await owner.put("/order-modes", { expectedRevision: now.json.draftRevision, orderModes: now.json.orderModes, orderRemote: { via: "whatsapp", days: 7, trip: 15 } })).status).toBe(200);
    await republish(request, cafe);
    const whatsapp = await interceptWhatsApp(context);
    await openGuest(page, cafe.slug);
    await addItem(page, "Flat white", 1);
    await delivery(page);
    await expect(send(page)).toHaveText("Send on WhatsApp");
    await send(page).click();
    await page.locator("[data-cf-count]").waitFor({ state: "visible", timeout: 15_000 });
    const link = page.locator("a.cf-done"), receiptTotal = money(await page.locator(".cf-total").first().innerText());
    expect(await link.getAttribute("href")).toMatch(/^https:\/\/(?:wa\.me|api\.whatsapp\.com)\//);
    await shot(page, SPEC, "13-whatsapp-receipt");
    await link.click();
    await expect.poll(() => whatsapp.urls.length, { timeout: 15_000 }).toBeGreaterThan(0);
    const url = new URL(whatsapp.urls[0]!), text = url.searchParams.get("text") ?? "";
    expect(url.pathname + url.search).toContain("201550000001");
    for (const part of ["Flat white", "Abu El Feda", receiptTotal.toFixed(2)]) expect(text).toContain(part);
    // the order goes one way only: no staff phone rings for it too
    await page.waitForTimeout(2_500);
    expect(sink.received.length).toBe(0);
    record(SPEC, "delivery-whatsapp", { receiptTotal, whatsappText: text.slice(0, 300) });
  } finally {
    await sink.close();
  }
});

test("J12 a loyalty gift won on one order is used on the next one's bill, with no scan, and comes off the guest's own part of a group order", async ({ page, browser, request }) => {
  test.setTimeout(300_000);
  const { cafe, sink } = await createLiveCafe(request, { name: `Gift Cafe ${uid()}`, menu: 4 });
  try {
    const staff = await createStaff(request, cafe);
    await setLoyalty(request, cafe, { stampsNeeded: 2, gift: { kind: "deal", deal: { kind: "order_off", pct: 50 } } } as never);
    await republish(request, cafe);
    const lock = await lockCounterPhone(request, cafe);
    const counter = counterApi(request, cafe, lock.token);
    expect((await counter.post("/sign-in", { cashierId: staff.cashierId, pin: staff.cashierPin })).status).toBeLessThan(300);
    const phone = `0115${String(Math.floor(Math.random() * 9_000_000) + 1_000_000)}`;
    expect((await counter.post("/stamp", { phone, idempotencyKey: uid("stamp") })).status).toBeLessThan(300);
    await openGuest(page, cafe.slug);
    const order = async (nth: number) => {
      await addItem(page, "Flat white", 2);
      await tab(page, 2).click();
      await page.locator("#table-number").fill("5");
      if (nth === 1) { await page.locator("#cart-name").fill("Nour"); await page.locator("#cart-phone").fill(phone); }
    };
    const confirm = async (nth: number) => {
      const id = ((await waitForPushes(sink, nth)).at(-1)!.payload as { o: string }).o;
      const answer = await counter.post<Record<string, unknown>>(`/orders/${id}`, { action: "done", stamp: {} });
      expect(answer.status, answer.text).toBeLessThan(300);
      return answer.json;
    };
    await order(1);
    const full = await billTotal(page);
    await send(page).click();
    await closeReceipt(page);
    await confirm(1);
    // the stamp film of a filled card: closed, then the guest orders again
    await page.getByRole("button", { name: "Done" }).click({ timeout: 30_000 });
    await page.reload();
    await order(2);
    const gift = page.locator(".gl");
    await expect(gift).toContainText("Your gift is ready", { timeout: 15_000 });
    await shot(page, SPEC, "14-gift-ready");
    await gift.getByRole("button", { name: "Use it now" }).click();
    await expect(gift).toContainText("Your gift is on the bill");
    const less = await billTotal(page);
    expect(less).toBeCloseTo(full / 2, 1);
    await shot(page, SPEC, "15-gift-on-the-bill");
    // with a friend's items too, it comes off this guest's part alone: the friend pays what they would without it
    const free = Date.now() + 125_000, friends = await friendsPhone(browser, cafe);
    await takeCode(page, await friends.code(["Espresso"], "Mona"));
    await friends.context.close();
    await expect(page.locator("#cart-items [data-pay]")).toHaveCount(2);
    await expect(page.locator("#cart-items [data-gift]")).toContainText("Gift: ");
    const [mine, hers] = (await pays(page)).map((one) => one.total) as [number, number];
    expect(hers / 45, "her part has the same service and tax as an order without a gift").toBeCloseTo(full / 130, 2);
    expect(mine + hers).toBeCloseTo(await billTotal(page), 2);
    await page.locator("#cart-items .cart-item").nth(1).locator("[data-step][data-remove]").click();
    await expect(page.locator(".cart-from")).toHaveCount(0);
    expect(await billTotal(page)).toBeCloseTo(less, 2);
    await page.locator("#table-number").fill("5");
    await fillWho(page, "Nour", phone);
    // one phone may send again after two minutes
    await page.waitForTimeout(Math.max(0, free - Date.now()));
    await send(page).click();
    await closeReceipt(page);
    expect(await confirm(2)).toMatchObject({ gift: { state: "used" } });
    await shot(page, SPEC, "16-gift-used");
    record(SPEC, "gift", { full, less });
  } finally {
    await sink.close();
  }
});
