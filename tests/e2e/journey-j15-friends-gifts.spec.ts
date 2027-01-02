// Journey J15: two friends' loyalty gifts in one shared cart, on both guests' phones, the cashier's phone and the day's Sales (owner,
// 2027-01-01). Sara's items are 100 and Ahmed's 200, each has a ready gift of half the order, and each gift works on its own person's
// items: 50 and 100 off, so the order is 150. Then Sara keeps her gift out; staff cancel an order that has both; and her gift is used
// elsewhere before Ahmed sends, or after he sent and before the confirm. Shared parts are journey-gift.ts and journey-guest.ts. Excludes
// the price rules (tests/unit/gift-pricing.test.ts) and the routes' own answers (tests/integration/phase1-shared-cart-gifts.test.ts).
import { join } from "node:path";
import { expect, test, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import { amounts, cardNow, closeFilm, earlierOrder, fits, giftShop, giveStamps, ITEM, latin, number, openOrder, orderFromCart, orderTab, PIN, reopen, ringAtTill, setPinByRoute, tillPhone, type Lang, type Shop } from "./journey-gift";
import { evidenceDir, isPhoneProject, menuDraft, MOBILE, ownerApi, republish, saveCatalog, WORKER } from "./journey-helpers";
import { addItem, fillWho, keepShownCode, openCode, openGuest, shownCode, tab, takeCode } from "./journey-guest";
import { openLocalDb } from "./journey-push";

const SPEC = "journey-j15-friends-gifts";
test.use({ viewport: MOBILE, actionTimeout: 10_000 });
test.beforeEach(() => { test.skip(!isPhoneProject(test.info()), "Journeys run once on the 390x844 phone project."); });

const SARAS: Record<Lang, string> = { en: "Espresso", ar: "إسبريسو" };   // 100; Ahmed's is ITEM, 200
const WORDS = {
  en: { sara: "Sara", ahmed: "Ahmed", goes: "Your gift will be used on your own items.", no: "Not this time", stays: "Your gift stays saved.", use: "Use it now", mine: "Your gift: Half price order", hers: "⁨Sara⁩'s gift: Half price order",
    used: "⁨Sara⁩'s gift was already used.", changed: "Prices or items changed. The new total is 200.00 EGP.", details: "Details", cancel: "Cancel order", yes: "Yes, cancel order", cancelled: "Order cancelled",
    gone: "Gift already used", lostTill: "The gift was already used, so it does not count on this order.", lost: "A friend's gift was already used. The total is now" },
  ar: { sara: "سارة", ahmed: "أحمد", goes: "هديتك ستُستخدم على أصنافك أنت.", no: "ليس هذه المرة", stays: "هديتك تبقى محفوظة لك.", use: "استخدمها الآن", mine: "هديتك: طلب بنصف السعر", hers: "هدية ⁨سارة⁩: طلب بنصف السعر",
    used: "هدية ⁨سارة⁩ استُخدمت من قبل.", changed: "200.00", details: "التفاصيل", cancel: "إلغاء الطلب", yes: "نعم، إلغاء الطلب", cancelled: "تم إلغاء الطلب",
    gone: "هدية استُخدمت من قبل", lostTill: "الهدية استُخدمت من قبل، فلا تُحسب في هذا الطلب.", lost: "هدية أحد أصدقائك استُخدمت من قبل. الإجمالي الآن" },
};

type Guest = { page: Page; name: string; phone: string; code: string; kept: { token: string; code: string } };
const picture = (page: Page, name: string) => page.screenshot({ path: join(evidenceDir(SPEC), `${name}.png`) });
const numbers = (page: Page, selector: string) => page.locator(`${selector} flow-number`).evaluateAll((all) => all.map((one) => Number(one.getAttribute("value"))));

/** No service, tax or offers; Sara's item is 100 and Ahmed's 200. */
async function plainShop(request: APIRequestContext, lang: Lang): Promise<Shop> {
  const shop = await giftShop(request, lang, { menu: 2, categories: 2, profile: { orderCharges: {} } });
  const menu = menuDraft(2, 2, shop.cafe.photoIds, "", shop.cafe.pageId);
  const saved = await saveCatalog(request, shop.cafe, { ...menu, products: menu.products.map((product, at) => ({ ...product, priceMinor: [10000, 20000][at]! })) });
  expect(saved.status, saved.text).toBeLessThan(300);
  await republish(request, shop.cafe);
  return shop;
}

/** Two guests' phones at twice the pixels, for pictures whose text can be read. */
async function guestPhone(browser: Browser, shop: Shop, who: string): Promise<Page> {
  const context = await browser.newContext({ viewport: MOBILE, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: shop.lang === "ar" ? "ar-EG" : "en-US",
    // a network of its own for each phone: one has 15 card reads a minute
    extraHTTPHeaders: { "cf-connecting-ip": `198.51.100.${Math.floor(Math.random() * 254) + 1}` } });
  await keepShownCode(context);
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  shop.watched.see(page, who);
  // the one refused send of step 3, and the browser's own note that a stamp film may not vibrate before a tap
  page.on("console", (line) => { if (line.type() === "error" && !/status of 409|navigator\.vibrate/.test(line.text())) consoleErrors.push(`${who}: ${line.text()}`); });
  await openGuest(page, shop.cafe.slug, shop.lang);
  return page;
}
let consoleErrors: string[] = [];

/** The page starts again as a guest whose number has a ready gift: what "Have a gift?" keeps (journey J13.4b does that on the screen). */
async function withGift(request: APIRequestContext, shop: Shop, page: Page, name: string): Promise<Guest> {
  const phone = number(), cardToken = await earlierOrder(request, shop, phone);
  let kept = { token: "", code: "" };
  // one network has 15 PIN calls a minute, and every test here comes from the same one
  const wait = { intervals: [15_000], timeout: 80_000 };
  await expect(() => setPinByRoute(request, shop, cardToken)).toPass(wait);
  await giveStamps(shop, phone, 2);
  await expect(async () => {
    const opened = await request.post(`${WORKER}/api/loyalty/pin/${shop.cafe.slug}/unlock`, { data: { phone, pin: PIN, gift: 1 } });
    expect(opened.status(), await opened.text()).toBe(200);
    kept = await opened.json() as typeof kept;
  }).toPass(wait);
  const guest = { page, name, phone, code: kept.code, kept };
  await startAgain(shop, guest);
  return guest;
}
/** The guest's phone with nothing on it but their card and its ready gift. */
async function startAgain(shop: Shop, { page, kept: { token, code, ...card } }: Guest) {
  await page.evaluate(({ slug, token, code, card }) => {
    localStorage.clear();
    localStorage.setItem(`nextap:card:${slug}`, token);
    localStorage.setItem(`nextap:stamps:${slug}`, JSON.stringify({ at: Date.now(), t: token.slice(-8), card, d: 0, code }));
  }, { slug: shop.cafe.slug, token, code, card });
  await reopen(page);
}

/** Sara's cart, and the window with her code and what it says of her gift. Her code's address. */
async function sarasCode(shop: Shop, sara: Guest): Promise<string> {
  await addItem(sara.page, SARAS[shop.lang]);
  await tab(sara.page, 2).click();
  await expect(sara.page.locator(".gl [data-gl=on]")).toBeVisible();
  await fillWho(sara.page, sara.name, sara.phone);
  const address = await openCode(sara.page);
  await expect(sara.page.locator(".gc")).toContainText(WORDS[shop.lang].goes);
  return address;
}

/** Ahmed's own item with his gift on it, then Sara's code. */
async function ahmedCollects(shop: Shop, ahmed: Guest, address: string) {
  await addItem(ahmed.page, ITEM[shop.lang]);
  await tab(ahmed.page, 2).click();
  const use = ahmed.page.locator(".gl [data-gl=on]");
  await expect(use).toHaveText(WORDS[shop.lang].use);
  await use.click();
  await expect.poll(() => total(ahmed.page)).toBe(100);
  await takeCode(ahmed.page, address);
}
const total = async (page: Page) => (await numbers(page, "#cart-summary .cart-sum-total"))[0];
/** The bill: its total, each person's total, and each gift beside what it takes off. */
const bill = async (page: Page) => ({ total: await total(page), split: (await Promise.all((await page.locator("#cart-items [data-pay]").all()).map((one) => one.locator("b flow-number").getAttribute("value")))).map(Number),
  gifts: await numbers(page, "#cart-summary [data-deals]"), under: await numbers(page, "#cart-items [data-gift]:not([hidden])") });

const readCard = async (shop: Shop, { phone }: Guest) => { const card = await cardNow(shop, phone); return [card.rewardsReady, card.rewardsRedeemed, card.held ?? null]; };
const READY = [1, 0, null], USED = [0, 1, null];
/** Today's confirmed money, in whole pounds; the cards' first orders are in it, so a step compares before and after. */
async function soldToday(request: APIRequestContext, shop: Shop): Promise<number> {
  const sales = await ownerApi(request, shop.cafe).get<{ today: string; days: Array<{ day: string; sales: { total: Record<string, number> } | null }> }>("/pager/sales");
  expect(sales.status, sales.text).toBe(200);
  return (sales.json.days.find(({ day }) => day === sales.json.today)?.sales?.total.EGP ?? 0) / 100;
}
const send = (shop: Shop, ahmed: Guest, table: string) => orderFromCart(ahmed.page, shop, { table, name: ahmed.name, phone: ahmed.phone, item: false });

/** The cashier's one Confirm on the ringing screen, then the order's details under Preparing. */
async function confirmAtTill(page: Page, shop: Shop, order: string, table: string) {
  await ringAtTill(page, shop, order);
  const confirm = page.getByTestId("ring-confirm");
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await expect(page.getByRole("alertdialog")).toBeHidden();
  await orderTab(page, "making").click();
  // the oldest order stands open there: when that is another one, a tap on his opens it
  const his = `${table} · ${WORDS[shop.lang].ahmed}`;
  await expect(openOrder(page)).toBeVisible();
  if (!(await openOrder(page).innerText()).includes(his)) await page.getByRole("button", { name: his }).click();
  await expect(openOrder(page)).toContainText(his);
}
/** Used at the counter with another order: her own code, taken by the cashier's scan. */
async function useElsewhere(shop: Shop, { code }: Guest) {
  const used = await shop.setup.post("/redeem-token", { token: code, expectedRewardsRedeemed: 0, idempotencyKey: `redeem-${crypto.randomUUID()}` });
  expect(used.status, used.text).toBeLessThan(300);
}

for (const lang of ["ar", "en"] as const) {
  const words = WORDS[lang];
  test(`J15.1 two friends' gifts in one order: 50 and 100 off, 150 on every screen (${lang})`, async ({ browser, request }) => {
    test.setTimeout(150_000);
    consoleErrors = [];
    const shop = await plainShop(request, lang);
    const phones = [await guestPhone(browser, shop, "sara"), await guestPhone(browser, shop, "ahmed")] as const;
    const till = await tillPhone(browser, request, shop);
    try {
      const sara = await withGift(request, shop, phones[0], words.sara), ahmed = await withGift(request, shop, phones[1], words.ahmed);
      const before = await soldToday(request, shop);
      const address = await sarasCode(shop, sara);
      await sara.page.waitForTimeout(3_500);   // the code's swarm settles
      await fits(sara.page, ".gc");
      await picture(sara.page, `friend-window-${lang}`);
      await ahmedCollects(shop, ahmed, address);
      await expect.poll(() => bill(ahmed.page)).toEqual({ total: 150, split: [100, 50], gifts: [100, 50], under: [100, 50] });
      await expect(ahmed.page.locator("#cart-summary [data-deals]")).toContainText(words.mine);
      await expect(ahmed.page.locator("#cart-summary [data-deals]")).toContainText(words.hers);
      await ahmed.page.waitForTimeout(1_000);
      await fits(ahmed.page);
      await picture(ahmed.page, `two-gifts-cart-${lang}`);

      const stored = () => ahmed.page.evaluate(() => JSON.stringify(Object.entries(localStorage)));
      expect(await stored(), "kept while it is in the cart").toContain(sara.code);
      const order = await send(shop, ahmed, "4");
      expect(await stored(), "gone with the order").not.toContain(sara.code);
      const card = ahmed.page.locator("#cart-orders");
      await confirmAtTill(till.page, shop, order, "4");
      await openOrder(till.page).getByRole("button", { name: words.details }).click();
      await expect.poll(async () => amounts(await openOrder(till.page).innerText())).toEqual(expect.arrayContaining([100, 50, 150]));
      await picture(till.page, `till-${lang}`);
      await expect.poll(() => readCard(shop, sara)).toEqual(USED);
      expect((await readCard(shop, ahmed)).slice(1)).toEqual(USED.slice(1));
      expect(await soldToday(request, shop) - before).toBe(150);
      await closeFilm(ahmed.page, 10_000);
      await expect.poll(async () => amounts(await card.innerText())).toContain(150);
      shop.watched.check();
      expect(consoleErrors).toEqual([]);
    } finally {
      for (const page of [...phones, till.page]) await page.context().close().catch(() => {});
      await shop.sink.close();
    }
  });
}

test("J15.2 to 5 her gift kept out, both back after a cancel, hers used elsewhere before the send, and lost before the confirm (ar)", async ({ browser, request }) => {
  test.setTimeout(240_000);
  consoleErrors = [];
  const lang = "ar", words = WORDS[lang], shop = await plainShop(request, lang);
  shop.watched.expected(/ahmed: 409 POST \/api\/pager\//);
  const phones = [await guestPhone(browser, shop, "sara"), await guestPhone(browser, shop, "ahmed")] as const;
  const both = async () => [await withGift(request, shop, phones[0], words.sara), await withGift(request, shop, phones[1], words.ahmed)] as const;
  // two pairs of cards, the second for step 4; their earlier orders are confirmed before the till is open, so none of them rings there
  const last = await both(), [sara, ahmed] = await both();
  const till = await tillPhone(browser, request, shop, { manager: true });
  try {
    await test.step("2. not this time", async () => {
      const withIt = await sarasCode(shop, sara), choice = sara.page.locator('.gc [data-gc="gift"]');
      await expect(choice).toHaveText(words.no);
      await choice.click();
      await expect(sara.page.locator(".gc")).toContainText(words.stays);
      const without = await shownCode(sara.page);
      expect(without).not.toBe(withIt);
      await ahmedCollects(shop, ahmed, without);
      await expect.poll(() => bill(ahmed.page)).toMatchObject({ total: 200, split: [100, 100], gifts: [100] });
      expect(await readCard(shop, sara)).toEqual(READY);
    });

    await test.step("5. staff cancel an order with both", async () => {
      for (const one of [sara, ahmed]) await startAgain(shop, one);
      await ahmedCollects(shop, ahmed, await sarasCode(shop, sara));
      await expect.poll(() => total(ahmed.page)).toBe(150);
      const order = await send(shop, ahmed, "5");
      await confirmAtTill(till.page, shop, order, "5");
      await expect.poll(() => readCard(shop, sara)).toEqual(USED);
      const mine = openOrder(till.page);
      await mine.getByRole("button", { name: words.cancel, exact: true }).click();
      await mine.getByRole("button", { name: words.yes }).click();
      await expect(till.page.getByText(words.cancelled).first()).toBeVisible();
      await expect.poll(() => readCard(shop, sara)).toEqual(READY);
      await expect.poll(async () => (await readCard(shop, ahmed))).toEqual(READY);
    });

    await test.step("3. used elsewhere before he sends", async () => {
      for (const one of [sara, ahmed]) await startAgain(shop, one);
      await ahmedCollects(shop, ahmed, await sarasCode(shop, sara));
      await expect.poll(() => total(ahmed.page)).toBe(150);
      await useElsewhere(shop, sara);
      const sent = shop.sink.received.length, { page } = ahmed;
      await page.locator("#table-number").fill("3");
      await fillWho(page, ahmed.name, ahmed.phone);
      const refused = page.waitForResponse((one) => one.request().method() === "POST" && new URL(one.url()).pathname === `/api/pager/${shop.cafe.slug}`);
      await page.locator("#cart-summary .cart-confirm").click();
      expect((await refused).status()).toBe(409);
      await expect(page.locator("#cart-summary .gl", { hasText: words.used })).toBeVisible();
      await expect(page.locator("#cart-summary .cart-status")).toContainText(words.changed);
      await expect.poll(() => bill(page)).toMatchObject({ total: 200, split: [100, 100], gifts: [100] });
      await page.waitForTimeout(1_000);
      await fits(page);
      await page.locator("#cart-summary .gl", { hasText: words.used }).evaluate((one) => one.scrollIntoView({ block: "center" }));
      await picture(page, "gift-gone-ar");
      expect(shop.sink.received.length, "no staff phone rang").toBe(sent);
      await expect(page.locator(".cf-overlay")).toHaveCount(0);
      const order = await send(shop, ahmed, "3");
      expect((await shop.setup.post(`/orders/${order}`, { action: "done", stamp: {} })).status).toBeLessThan(300);
    });

    await test.step("4. lost after he sent, before the confirm", async () => {
      const [sara, ahmed] = last, before = await soldToday(request, shop);
      for (const one of last) await startAgain(shop, one);
      await ahmedCollects(shop, ahmed, await sarasCode(shop, sara));
      await expect.poll(() => total(ahmed.page)).toBe(150);
      const order = await send(shop, ahmed, "6");
      // the order's hour on her gift is over, and she used it at the counter
      const db = openLocalDb();
      try { expect(db.prepare("UPDATE loyalty_cards SET gift_hold_until=1 WHERE gift_hold_order=? AND phone_last3=?").run(order, sara.phone.slice(-3)).changes).toBe(1); } finally { db.close(); }
      await useElsewhere(shop, sara);
      await confirmAtTill(till.page, shop, order, "6");
      await expect.poll(async () => latin(await till.page.locator("body").innerText()), "what staff charge").toContain(words.lostTill);
      await picture(till.page, "lost-till-ar");
      await openOrder(till.page).getByRole("button", { name: words.details }).click();
      // what to charge, his gift alone off and the total; in Details the two items, the subtotal, the total and his gift
      await expect.poll(async () => amounts(await openOrder(till.page).innerText())).toEqual([200, 100, 200, 200, 100, 300, 200, 100]);
      await closeFilm(ahmed.page, 10_000);
      const card = ahmed.page.locator("#cart-orders");
      await expect(card).toContainText(words.lost);
      // the paper above that sentence, drawn before the gift was lost
      await expect.poll(async () => amounts(await card.locator(".cf-sum").innerText())).toEqual([200]);
      await expect(card.locator(".cf-sums")).toContainText(words.gone);
      expect(amounts(await card.locator(".cf-sums").innerText()), "300 less his 100 and her 50, and her 50 back").toEqual([300, 100, 50, 50]);
      await card.scrollIntoViewIfNeeded();
      await picture(ahmed.page, "lost-guest-ar");
      expect(await soldToday(request, shop) - before).toBe(200);
    });
    shop.watched.check();
    expect(consoleErrors).toEqual([]);
  } finally {
    for (const page of [...phones, till.page]) await page.context().close().catch(() => {});
    await shop.sink.close();
  }
});
