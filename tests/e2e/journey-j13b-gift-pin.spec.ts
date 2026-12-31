// Journey J13 (5 to 7): what is around the gift, in English and Arabic (owner, 2026-12-30). A manager puts the gift on an order
// with no word from the customer; a cashier with only the number is told the customer or a manager is needed; "Forgot PIN" with
// no email service says so; a manager clears the PIN and the customer sets a new one on the same phone. A ready order with a
// bundle offer and an item without a photo shows the offer's photo and no café logo among the dishes, and a reload on the menu
// goes to the cart once and is never blank. The stamps card keeps "3 of 6" on one line, and denied notifications are said after
// the tap. Journeys 1 to 4 are journey-j13-gift-pin.spec.ts; shared parts are journey-gift.ts.
//
// Set by the browser, not by a person: the denied notification permission (CDP Browser.setPermission). Straight to the Worker:
// the offer, the item without a photo, the stamps that fill cards, and J13.6's Confirm and Ready.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { cardNow, closeFilm, customerPhone, earlierOrder, fits, giftShop, giveStamps, latin, NEW_PIN, number, orderFromCart, orderTab,
  PIN, received, reopen, ringAtTill, tillPhone, typePin, amounts, type Lang, type Shop } from "./journey-gift";
import { setLoyalty } from "./journey-cashier";
import { evidenceDir, isPhoneProject, MOBILE, ownerApi, ownerHeaders, republish, saveCatalog, shot, WORKER } from "./journey-helpers";
import { addItem, openGuest, tab } from "./journey-guest";

const SPEC = "journey-j13-gift-pin";
const NARROW = { width: 320, height: 693 };
test.use({ viewport: MOBILE });
test.beforeEach(() => { test.skip(!isPhoneProject(test.info()), "Journeys run once on the 390x844 phone project."); });
test.beforeAll(() => { evidenceDir(SPEC); });

const WORDS = {
  en: { saved: "Saved. The café will ask for it", needs: "scan the code on the customer's phone, or ask a manager", find: "Find card", cleared: "PIN cleared.", wrong: "Wrong PIN",
    cardSaved: "Saved.", noEmail: "Email is not available now. Ask the manager.", gift: "Half price order", offer: "Morning pair", item: "Cappuccino",
    of: "3 of 6", blocked: "Notifications are blocked for this site.", reward: "A large iced caramel latte and a butter croissant" },
  ar: { saved: "تم الحفظ. سيطلبه المقهى", needs: "امسح الكود على هاتف العميل، أو اطلب من المدير", find: "ابحث عن البطاقة", cleared: "تم مسح الرقم السري", wrong: "الرقم السري غير صحيح",
    cardSaved: "تم الحفظ.", noEmail: "البريد غير متاح الآن. اسأل المدير.", gift: "طلب بنصف السعر", offer: "ثنائي الصباح", item: "كابتشينو",
    of: "3 من 6", blocked: "الإشعارات محظورة لهذا الموقع.", reward: "لاتيه كراميل مثلج كبير مع كرواسون بالزبدة" },
};
const languages: Lang[] = ["en", "ar"];
const said = (locator: Locator) => expect.poll(async () => latin((await locator.allTextContents()).join(" ")), { timeout: 20_000 });
const confirmOrder = async (shop: Shop, id: string) => {
  const done = await shop.setup.post(`/orders/${id}`, { action: "done", stamp: {} });
  expect(done.status, done.text).toBeLessThan(300);
};
/** The number on the cashier's Stamps page, and its card opened without a stamp. */
async function findCard(page: Page, phone: string, find: string): Promise<void> {
  await page.locator('[data-help="counter.nav-stamps"]').click();
  await page.locator("#guest-phone").fill(phone);
  await page.getByRole("button", { name: find }).click();
}
/** The page in front is there to be seen: not inert, with words on it and something of it in the middle of the screen. */
const front = (page: Page) => page.evaluate(() => {
  const shown = [...document.querySelectorAll<HTMLElement>(".page")].filter((one) => !one.inert);
  const middle = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
  return { ids: shown.map((one) => one.id), words: shown.map((one) => one.innerText.trim().length > 20), inView: shown.some((one) => one.contains(middle)) };
});

for (const language of languages) {
  const words = WORDS[language];

  test(`J13.5 a manager gives the gift, a cashier cannot by number, and a cleared PIN is set again (${language})`, async ({ browser, request }) => {
    test.setTimeout(240_000);
    const shop = await giftShop(request, language), phone = number();
    // the two refusals the journey means to cause: no email service, and the old PIN after the manager cleared it
    shop.watched.expected(/customer: 503 POST \/api\/loyalty\/pin\/[^/]+\/forgot$/);
    shop.watched.expected(/customer: 403 POST \/api\/loyalty\/pin\/[^/]+\/change$/);
    const guest = await customerPhone(browser, shop);
    const boss = await tillPhone(browser, request, shop, { manager: true, who: "manager" });
    const till = await tillPhone(browser, request, shop);
    try {
      const first = await orderFromCart(guest.page, shop, { table: "2", name: "Mona", phone });
      await confirmOrder(shop, first);
      await reopen(guest.page);
      await tab(guest.page, 2).click();
      await closeFilm(guest.page, 15_000);
      await received(guest.page);
      const offer = guest.page.locator("#cart-stamps .pin-offer");
      await offer.click();
      await typePin(guest.page, "#pin-card", { pin: PIN, again: PIN });
      await said(guest.page.locator("#pin-card .pin-say")).toContain(words.saved);
      await guest.page.locator("#pin-card .pay-btn[data-md-close]").click();
      await giveStamps(shop, phone, 2);

      const second = await orderFromCart(guest.page, shop, { table: "3", name: "Mona", phone });
      await ringAtTill(boss.page, shop, second);
      await boss.page.getByTestId("ring-confirm").click();
      await expect(boss.page.getByRole("alertdialog")).toBeHidden();
      await orderTab(boss.page, "making").click();
      await expect(boss.page.getByTestId("cashier-ready")).toBeVisible({ timeout: 15_000 });
      await boss.page.getByTestId("use-gift").click();
      const panel = boss.page.getByTestId("gift-panel");
      await expect(panel.locator("dd")).toHaveCount(2, { timeout: 15_000 });
      const [now, less] = amounts(await panel.locator("dl").innerText());
      await expect(boss.page.getByTestId("gift-ask")).toHaveCount(0);
      await boss.page.getByTestId("gift-use").click();
      await boss.page.getByTestId("gift-use-confirm").click();
      const onTill = boss.page.getByTestId("gift-on-order");
      await expect(onTill).toBeVisible({ timeout: 15_000 });
      expect(amounts(await onTill.innerText())).toEqual([less, now]);
      await onTill.scrollIntoViewIfNeeded();
      await shot(boss.page, SPEC, `${language}-5a-manager-gave-it`);
      await said(guest.page.locator("#cart-orders")).toContain(less!.toFixed(2));
      expect((await cardNow(shop, phone)).rewardsRedeemed).toBe(1);

      // a second gift, and a cashier who has nothing but the number
      await giveStamps(shop, phone, 2);
      expect((await cardNow(shop, phone)).rewardsReady).toBe(1);
      await findCard(till.page, phone, words.find);
      const needs = till.page.getByTestId("gift-needs-customer");
      await expect(needs).toContainText(words.needs);
      await needs.scrollIntoViewIfNeeded();
      await fits(till.page);
      await shot(till.page, SPEC, `${language}-5b-cashier-by-number`);

      // Forgot PIN with no email service
      await received(guest.page);
      await offer.click();
      await guest.page.locator('#pin-card [data-pin="forgot"]').click();
      await guest.page.locator('#pin-card input[name="email"]').fill("mona@example.com");
      await guest.page.locator('#pin-card button[type="submit"]').click();
      await expect(guest.page.locator("#pin-card .pin-err")).toContainText(words.noEmail);
      await shot(guest.page, SPEC, `${language}-5c-forgot-no-email`);
      await guest.page.locator('#pin-card [data-pin="back"]').click();
      await expect(guest.page.locator('#pin-card input[name="old"]')).toBeVisible();
      await guest.page.keyboard.press("Escape");
      await expect(guest.page.locator("#pin-card[open]")).toHaveCount(0);

      await findCard(boss.page, phone, words.find);
      await boss.page.getByTestId("clear-pin").click();
      await boss.page.getByTestId("clear-pin-go").click();
      await expect(boss.page.getByText(words.cleared)).toBeVisible({ timeout: 15_000 });
      await shot(boss.page, SPEC, `${language}-5d-pin-cleared`);

      // the phone that set the PIN still offers "Change": the old PIN is gone, so it must also offer a new one
      await offer.click();
      await typePin(guest.page, "#pin-card", { old: PIN, pin: NEW_PIN, again: NEW_PIN });
      await expect(guest.page.locator("#pin-card .pin-err")).toContainText(words.wrong);
      await fits(guest.page, "#pin-card");
      await shot(guest.page, SPEC, `${language}-5e-old-pin-refused`);
      await guest.page.locator('#pin-card [data-pin="new"]').click({ timeout: 5_000 });
      await typePin(guest.page, "#pin-card", { pin: NEW_PIN, again: NEW_PIN });
      await said(guest.page.locator("#pin-card .pin-say")).toContain(words.saved);
      const unlocked = await request.post(`${WORKER}/api/loyalty/pin/${shop.cafe.slug}/unlock`, { data: { phone, pin: NEW_PIN } });
      expect(unlocked.status(), await unlocked.text()).toBe(200);
      shop.watched.check();
    } finally {
      await guest.context.close().catch(() => {});
      await boss.context.close().catch(() => {});
      await till.context.close().catch(() => {});
      await shop.sink.close();
    }
  });

  test(`J13.6 a ready order shows the offer's photo and no logo among the dishes, and a reload on the menu goes to the cart once (${language})`, async ({ browser, request }) => {
    test.setTimeout(240_000);
    const shop = await giftShop(request, language);
    // publishing an offer also asks for the page's Publish right, under its own revision header
    const owner = ownerApi(request, shop.cafe, { ...ownerHeaders, "x-owner-schedule-page-publish-module-revision": "1" });
    // Cappuccino loses its photo; a two-item offer gets one of its own that no item uses
    const catalog = await owner.get<{ categories: unknown[]; products: Array<Record<string, unknown>> }>("/catalog");
    const products = catalog.json.products.map((product) => {
      if (product.id !== shop.cafe.productIds[2]) return product;
      return Object.fromEntries(Object.entries(product).filter(([key]) => key !== "imageAssetId" && key !== "imageContentType"));
    });
    expect((await saveCatalog(request, shop.cafe, { categories: catalog.json.categories, products })).status).toBeLessThan(300);
    const offerPhoto = shop.cafe.photoIds[6]!, scheduleId = `offer-${crypto.randomUUID()}`;
    const saved = await owner.put<{ revision: number; generation: number }>(`/schedules/${scheduleId}`, {
      kind: "offer", expectedRevision: 0, expectedGeneration: 0, timezone: "Africa/Cairo", allDay: false,
      startsAtUtc: new Date(Date.now() - 3_600_000).toISOString(), endsAtUtc: new Date(Date.now() + 86_400_000).toISOString(),
      draft: { productIds: [shop.cafe.productIds[0], shop.cafe.productIds[3]], discount: { type: "price", value: 9000 }, title: "Morning pair", titleAr: "ثنائي الصباح", badge: "combo", imageAssetId: offerPhoto },
      idempotencyKey: `save-${scheduleId}`,
    });
    expect(saved.status, saved.text).toBeLessThan(300);
    await republish(request, shop.cafe);
    const live = await owner.post(`/schedules/${scheduleId}/publish`, { expectedRevision: saved.json.revision, expectedGeneration: saved.json.generation, operationId: `op-${scheduleId}`, idempotencyKey: `publish-${scheduleId}` });
    expect(live.status, live.text).toBeLessThan(300);

    const guest = await customerPhone(browser, shop);
    const page = guest.page;
    try {
      page.setDefaultTimeout(20_000);
      // the offer from the menu's offers row, then the item that has no photo
      await tab(page, 1).click();
      await page.locator("#offers .product.is-offer .pc").first().click();
      await page.locator("dialog.sheet-dialog[open] #add-cart").click();
      await page.locator("#sheet-close").click();
      await expect(page.locator("dialog.sheet-dialog[open]")).toHaveCount(0, { timeout: 10_000 });
      await addItem(page, words.item);
      const order = await orderFromCart(page, shop, { table: "5", name: "Mona", phone: number(), item: false });

      // the reload is on the menu, before the page has heard that the order is ready
      await tab(page, 1).click();
      await reopen(page);
      await tab(page, 1).click();
      await confirmOrder(shop, order);
      const ready = await shop.setup.post(`/orders/${order}`, { action: "ready" });
      expect(ready.status, ready.text).toBeLessThan(300);
      await reopen(page);
      await expect.poll(async () => (await front(page)).ids, { timeout: 30_000 }).toEqual(["page-cart"]);
      await page.waitForTimeout(2_000);
      await closeFilm(page);
      expect(await front(page)).toEqual({ ids: ["page-cart"], words: [true], inView: true });

      // the dishes over the torn paper: one card, the offer's own photo; no logo stands for a dish
      const dishes = page.locator("#cart-orders .rp-up .rp-t");
      await expect(dishes.locator("img.pg-p")).toHaveCount(1, { timeout: 20_000 });
      await expect(dishes).toHaveCount(1);
      await expect(dishes.locator(".pg-l")).toHaveCount(0);
      expect(await dishes.locator("img.pg-p").getAttribute("src")).toContain(offerPhoto);
      await dishes.first().scrollIntoViewIfNeeded();
      await page.waitForTimeout(1_500);
      await fits(page);
      await shot(page, SPEC, `${language}-6a-ready-dishes`);

      // once: back on the menu, a reload stays off the cart and shows a page
      await tab(page, 1).click();
      await expect.poll(async () => (await front(page)).ids).not.toContain("page-cart");
      await reopen(page);
      await page.waitForTimeout(12_000);
      const after = await front(page);
      expect([after.ids.includes("page-cart"), after.ids.length, after.words, after.inView], `after the second reload: ${JSON.stringify(after)}`).toEqual([false, 1, [true], true]);
      await shot(page, SPEC, `${language}-6b-reload-after`);
      shop.watched.check();
    } finally {
      await guest.context.close().catch(() => {});
      await shop.sink.close();
    }
  });

  test(`J13.7 "3 of 6" stays on one line at 390 and 320, and denied notifications are said after the tap (${language})`, async ({ browser, request }) => {
    test.setTimeout(240_000);
    const shop = await giftShop(request, language), phone = number();
    await setLoyalty(request, shop.cafe, { stampsNeeded: 6, rewardEn: WORDS.en.reward, rewardAr: WORDS.ar.reward } as never);
    await republish(request, shop.cafe);
    await earlierOrder(request, shop, phone);
    await giveStamps(shop, phone, 1);
    const context = await browser.newContext({ viewport: MOBILE, hasTouch: true, isMobile: true, locale: language === "ar" ? "ar-EG" : "en-US" });
    const page = await context.newPage();
    shop.watched.see(page, "customer");
    const devtools = await context.newCDPSession(page);
    await devtools.send("Browser.setPermission", { permission: { name: "notifications" }, setting: "denied", origin: WORKER });
    try {
      await openGuest(page, shop.cafe.slug, language);
      expect(await page.evaluate(() => Notification.permission)).toBe("denied");
      const order = await orderFromCart(page, shop, { table: "2", name: "Mona", phone });
      const card = page.locator("#cart-orders");
      const notify = card.locator('[data-notify="ring"]').filter({ visible: true });
      await expect(notify).toBeVisible({ timeout: 15_000 });
      await expect(card).not.toContainText(words.blocked);
      await notify.scrollIntoViewIfNeeded();
      await notify.click();
      const note = card.locator("p").filter({ hasText: words.blocked, visible: true });
      await expect(note).toHaveCount(1, { timeout: 15_000 });
      await note.scrollIntoViewIfNeeded();
      await fits(page);
      await shot(page, SPEC, `${language}-7a-notifications-blocked`);

      await confirmOrder(shop, order);
      await reopen(page);
      await tab(page, 2).click();
      await closeFilm(page, 15_000);
      await received(page);
      const count = page.locator("#cart-stamps .cart-desc", { hasText: words.of });
      await expect(count).toBeVisible({ timeout: 20_000 });
      await said(page.locator("#cart-stamps")).toContain(words.reward.slice(-12).toLowerCase());
      for (const size of [MOBILE, NARROW]) {
        await page.setViewportSize(size);
        await page.waitForTimeout(600);
        await count.scrollIntoViewIfNeeded();
        const lines = await count.evaluate((element) => {
          const range = document.createRange();
          range.selectNodeContents(element);
          return new Set([...range.getClientRects()].map((box) => Math.round(box.top))).size;
        });
        expect(lines, `"${words.of}" at ${size.width}`).toBe(1);
        await fits(page, "#cart-stamps");
        await shot(page, SPEC, `${language}-7b-stamps-${size.width}`);
      }
      shop.watched.check();
    } finally {
      await context.close().catch(() => {});
      await shop.sink.close();
    }
  });
}
