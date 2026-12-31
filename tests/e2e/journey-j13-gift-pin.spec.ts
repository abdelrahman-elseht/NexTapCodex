// Journey J13 (1 to 4): a customer's gift and their PIN, on both screens, in English and Arabic (owner, 2026-12-30). The cashier
// asks, the customer's window opens by itself, a wrong PIN is refused and the right one puts the gift on; "Not now", "Take back"
// and a request that ran out spend nothing; a cancelled order gives the gift back and reads its old total on the guest's page,
// the cashier's phone and the owner's history; and a second browser on the number and PIN gets the code and uses the gift in a
// cart order, also from "Have a gift?" on a browser that keeps nothing (4b). Journeys 5 to 7 are journey-j13b-gift-pin.spec.ts; shared parts are journey-gift.ts. Excludes the rules
// themselves (tests/integration/phase1-loyalty-gift-approval, -pin, phase1-counter-gift) and what only a real phone shows.
// The only clock shift: journey 2 moves both pages' clocks past the request's ten minutes; the Worker's clock is not moved.
import { expect, test, type Locator } from "@playwright/test";
import { amounts, cardNow, closeFilm, customerPhone, earlierOrder, fits, giftShop, giveStamps, ITEM, latin, leaveRing, lookAtGift, number, openNotification, openOrder, orderFromCart, orderTab,
  PIN, received, reopen, reopenTill, ringAtTill, setPinByRoute, tillPhone, typePin, WRONG_PIN, type Lang, type Shop } from "./journey-gift";
import { evidenceDir, isPhoneProject, MOBILE, openOwner, ownerRoute, shot } from "./journey-helpers";
import { addItem, tab } from "./journey-guest";

const SPEC = "journey-j13-gift-pin";
const NARROW = { width: 320, height: 693 };
test.use({ viewport: MOBILE });
test.beforeEach(() => { test.skip(!isPhoneProject(test.info()), "Journeys run once on the 390x844 phone project."); });
test.beforeAll(() => { evidenceDir(SPEC); });

const WORDS = {
  en: { saved: "Saved. The café will ask for it", title: "The café asks to use your gift", wrong: "Wrong PIN", done: "Done. Your new total is", took: "The café took the request back", expired: "The request timed out",
    no: "The customer said no. Nothing was used.", late: "No answer in time. Nothing was used.", cancel: "Cancel order", yes: "Yes, cancel order", cancelled: "Order cancelled", off: "The café cancelled this order",
    gift: "Half price order", got: "Done. Close this", code: "Show my code", free: "Use my free item", have: "Have a gift? Get it with your number and PIN", ready: "Your free item is ready", use: "Use it now", on: "Your gift is on the bill", close: "Close", details: "Details" },
  ar: { saved: "تم الحفظ. سيطلبه المقهى", title: "المقهى يطلب استخدام هديتك", wrong: "الرقم السري غير صحيح", done: "تم. الإجمالي الجديد", took: "سحب المقهى الطلب", expired: "انتهى وقت الطلب",
    no: "رفض العميل. لم تُستخدم الهدية.", late: "انتهى الوقت دون رد. لم تُستخدم الهدية.", cancel: "إلغاء الطلب", yes: "نعم، إلغاء الطلب", cancelled: "تم إلغاء الطلب", off: "ألغى المقهى هذا الطلب",
    gift: "طلب بنصف السعر", got: "تم. أغلق النافذة", code: "اعرض الكود", free: "استخدم هديتي", have: "لديك هدية؟ احصل عليها برقمك والرقم السري", ready: "هديتك جاهزة", use: "استخدمها الآن", on: "هديتك في الفاتورة", close: "إغلاق", details: "التفاصيل" },
};
const languages: Lang[] = ["en", "ar"];
const said = (locator: Locator) => expect.poll(async () => latin((await locator.allTextContents()).join(" ")), { timeout: 20_000 });

/** A number whose card has a gift ready and a PIN set, all by set-up. */
async function readyCustomer(request: Parameters<typeof earlierOrder>[0], shop: Shop) {
  const phone = number();
  const token = await earlierOrder(request, shop, phone);
  await setPinByRoute(request, shop, token);
  await giveStamps(shop, phone, 2);
  expect((await cardNow(shop, phone)).rewardsReady).toBe(1);
  return phone;
}

for (const language of languages) {
  const words = WORDS[language];

  test(`J13.1 the customer sets a PIN, the cashier asks, a wrong PIN is refused and the right one puts the gift on both screens (${language})`, async ({ browser, request }) => {
    test.setTimeout(240_000);
    const shop = await giftShop(request, language), phone = number();
    shop.watched.expected(/customer: 403 POST \/api\/loyalty\/pin\/[^/]+\/use$/);
    const guest = await customerPhone(browser, shop);
    const till = await tillPhone(browser, request, shop);
    try {
      const first = await orderFromCart(guest.page, shop, { table: "2", name: "Mona", phone });
      const confirmed = await shop.setup.post(`/orders/${first}`, { action: "done", stamp: {} });
      expect(confirmed.status, confirmed.text).toBeLessThan(300);
      await reopen(guest.page);
      await tab(guest.page, 2).click();
      await closeFilm(guest.page, 15_000);
      await received(guest.page);
      const offer = guest.page.locator("#cart-stamps .pin-offer");
      await offer.scrollIntoViewIfNeeded({ timeout: 20_000 });
      await offer.click();
      await expect(guest.page.locator("#pin-card input[name=pin]")).toBeVisible();
      await fits(guest.page, "#pin-card");
      await shot(guest.page, SPEC, `${language}-1a-set-pin`);
      await typePin(guest.page, "#pin-card", { pin: PIN, again: PIN });
      await said(guest.page.locator("#pin-card .pin-say")).toContain(words.saved);
      await guest.page.locator("#pin-card .pay-btn[data-md-close]").click();
      await expect(guest.page.locator("#pin-card[open]")).toHaveCount(0);
      await giveStamps(shop, phone, 2);
      expect((await cardNow(shop, phone)).rewardsReady).toBe(1);

      const second = await orderFromCart(guest.page, shop, { table: "3", name: "Mona", phone });
      await ringAtTill(till.page, shop, second);
      const confirm = till.page.getByTestId("ring-confirm");
      await expect(confirm).toBeEnabled();
      await confirm.click();
      await expect(till.page.getByRole("alertdialog")).toBeHidden();
      await orderTab(till.page, "making").click();
      await expect(till.page.getByTestId("cashier-ready")).toBeVisible({ timeout: 15_000 });
      const [now, less] = await lookAtGift(till.page);
      await fits(till.page);
      await shot(till.page, SPEC, `${language}-1b-till-both-totals`);
      await till.page.setViewportSize(NARROW);
      await till.page.getByTestId("gift-panel").scrollIntoViewIfNeeded();
      await fits(till.page);
      await shot(till.page, SPEC, `${language}-1b-till-both-totals-320`);
      await till.page.setViewportSize(MOBILE);
      await till.page.getByTestId("gift-ask").click();
      await expect(till.page.getByTestId("gift-waiting")).toBeVisible();

      const ask = guest.page.locator("#pin-ask[open]");
      await expect(ask, "the window opens by itself").toBeVisible({ timeout: 30_000 });
      await said(ask).toContain(words.title);
      expect(amounts(await ask.locator(".pin-sums").innerText())).toEqual([now, less]);
      await guest.page.waitForTimeout(700);
      await fits(guest.page, "#pin-ask");
      await shot(guest.page, SPEC, `${language}-1c-guest-window`);
      await guest.page.setViewportSize(NARROW);
      await guest.page.waitForTimeout(500);
      await fits(guest.page, "#pin-ask");
      await shot(guest.page, SPEC, `${language}-1c-guest-window-320`);
      await guest.page.setViewportSize(MOBILE);

      await typePin(guest.page, "#pin-ask", { pin: WRONG_PIN });
      await expect(ask.locator(".pin-err")).toContainText(words.wrong);
      await expect(till.page.getByTestId("gift-on-order")).toHaveCount(0);
      await expect(till.page.getByTestId("gift-waiting")).toBeVisible();
      await shot(guest.page, SPEC, `${language}-1d-wrong-pin`);
      await typePin(guest.page, "#pin-ask", { pin: PIN });
      await said(ask.locator(".pin-say")).toContain(words.done);
      expect(amounts(await ask.locator(".pin-say").innerText())).toEqual([less]);

      const onTill = till.page.getByTestId("gift-on-order");
      await expect(onTill).toBeVisible({ timeout: 15_000 });
      await said(onTill).toContain(words.gift);
      expect(amounts(await onTill.innerText())).toEqual([less, now]);
      const close = ask.locator("[data-pin=ok]");
      if (await close.count()) await close.click();
      await expect(guest.page.locator("#pin-ask[open]")).toHaveCount(0, { timeout: 15_000 });
      await closeFilm(guest.page, 1_500);
      const card = guest.page.locator("#cart-orders");
      const shows = async () => {
        await said(card).toContain(words.gift);
        await said(card).toContain(less.toFixed(2));
      };
      await shows();
      await card.scrollIntoViewIfNeeded();
      await fits(guest.page);
      await shot(guest.page, SPEC, `${language}-1e-guest-new-total`);
      await onTill.scrollIntoViewIfNeeded();
      await shot(till.page, SPEC, `${language}-1e-till-new-total`);

      await reopen(guest.page);
      await tab(guest.page, 2).click();
      await closeFilm(guest.page, 1_500);
      await shows();
      await card.scrollIntoViewIfNeeded();
      await shot(guest.page, SPEC, `${language}-1f-guest-reloaded`);
      await reopenTill(till.page);
      await orderTab(till.page, "making").click();
      await expect(onTill).toBeVisible({ timeout: 15_000 });
      expect(amounts(await onTill.innerText())).toEqual([less, now]);
      await onTill.scrollIntoViewIfNeeded();
      await shot(till.page, SPEC, `${language}-1f-till-reloaded`);
      shop.watched.check();
    } finally {
      await guest.context.close().catch(() => {});
      await till.context.close().catch(() => {});
      await shop.sink.close();
    }
  });

  test(`J13.2 Not now, Take back and a request that ran out each spend nothing (${language})`, async ({ browser, request }) => {
    test.setTimeout(240_000);
    const shop = await giftShop(request, language), phone = number();
    await earlierOrder(request, shop, phone);
    await giveStamps(shop, phone, 2);
    const guest = await customerPhone(browser, shop, { clock: true });
    const till = await tillPhone(browser, request, shop, { clock: true });
    try {
      const order = await orderFromCart(guest.page, shop, { table: "3", name: "Mona", phone });
      await ringAtTill(till.page, shop, order);
      await leaveRing(till.page);
      await expect(openOrder(till.page)).toBeVisible();
      const ask = guest.page.locator("#pin-ask[open]"), last = till.page.getByTestId("gift-last");
      const askThem = async () => {
        await lookAtGift(till.page);
        await till.page.getByTestId("gift-ask").click();
        await expect(till.page.getByTestId("gift-waiting")).toBeVisible();
        await expect(ask.locator("input[name=pin]")).toBeVisible({ timeout: 30_000 });
        await guest.page.waitForTimeout(600);
      };
      const unused = async () => {
        const card = await cardNow(shop, phone);
        expect([card.rewardsReady, card.rewardsRedeemed, card.held ?? null]).toEqual([1, 0, null]);
      };

      await askThem();
      await ask.locator("[data-pin=no]").click();
      await expect(ask).toHaveCount(0, { timeout: 15_000 });
      await said(last).toContain(words.no);
      await unused();
      await last.scrollIntoViewIfNeeded();
      await shot(till.page, SPEC, `${language}-2a-till-not-now`);

      await askThem();
      await till.page.getByTestId("gift-take-back").click();
      await said(ask.locator(".pin-say")).toContain(words.took);
      await expect(till.page.getByTestId("gift-waiting")).toHaveCount(0);
      await expect(till.page.getByTestId("use-gift")).toBeVisible();
      await shot(guest.page, SPEC, `${language}-2b-guest-taken-back`);
      await ask.locator("[data-pin=ok]").click();
      await expect(ask).toHaveCount(0, { timeout: 15_000 });
      await unused();

      await askThem();
      await guest.page.clock.fastForward(10 * 60_000 + 5_000);
      await said(ask.locator(".pin-say")).toContain(words.expired);
      await shot(guest.page, SPEC, `${language}-2c-guest-ran-out`);
      await till.page.clock.fastForward(10 * 60_000 + 5_000);
      await said(last).toContain(words.late);
      await expect(till.page.getByTestId("gift-waiting")).toHaveCount(0);
      await expect(till.page.getByTestId("use-gift")).toBeVisible();
      await last.scrollIntoViewIfNeeded();
      await shot(till.page, SPEC, `${language}-2c-till-ran-out`);
      await unused();
      shop.watched.check();
    } finally {
      await guest.context.close().catch(() => {});
      await till.context.close().catch(() => {});
      await shop.sink.close();
    }
  });

  test(`J13.3 staff cancel the order: the gift is ready again and all three screens show the old total (${language})`, async ({ browser, request }) => {
    test.setTimeout(240_000);
    const shop = await giftShop(request, language), phone = await readyCustomer(request, shop);
    const guest = await customerPhone(browser, shop);
    const till = await tillPhone(browser, request, shop);
    // the phone that cancels takes the order off at once, so a manager cancels and the cashier's phone shows what is left of it
    const boss = await tillPhone(browser, request, shop, { manager: true, who: "manager" });
    const ownerContext = await browser.newContext({ viewport: MOBILE, hasTouch: true, isMobile: true });
    try {
      const order = await orderFromCart(guest.page, shop, { table: "3", name: "Mona", phone });
      await ringAtTill(boss.page, shop, order);
      await leaveRing(boss.page);
      const notification = await ringAtTill(till.page, shop, order);
      await till.page.getByTestId("ring-confirm").click();
      await expect(till.page.getByRole("alertdialog")).toBeHidden();
      await orderTab(till.page, "making").click();
      await expect(till.page.getByTestId("cashier-ready")).toBeVisible({ timeout: 15_000 });
      const [now, less] = await lookAtGift(till.page);
      await till.page.getByTestId("gift-ask").click();
      await expect(guest.page.locator("#pin-ask[open] input[name=pin]")).toBeVisible({ timeout: 30_000 });
      await typePin(guest.page, "#pin-ask", { pin: PIN });
      await expect(till.page.getByTestId("gift-on-order")).toBeVisible({ timeout: 15_000 });
      await expect(guest.page.locator("#pin-ask[open]")).toHaveCount(0, { timeout: 20_000 });
      await said(guest.page.locator("#cart-orders")).toContain(less.toFixed(2));

      await reopenTill(boss.page);
      await orderTab(boss.page, "making").click();
      await openOrder(boss.page).getByRole("button", { name: words.cancel, exact: true }).click();
      await openOrder(boss.page).getByRole("button", { name: words.yes }).click();
      await expect(boss.page.getByText(words.cancelled).first()).toBeVisible({ timeout: 15_000 });
      // a cancelled order stays on no tab; a tap on its notification is what opens it on the cashier's phone
      await openNotification(till.page, notification);
      await orderTab(till.page, "new").click();
      const gone = till.page.getByTestId("gift-gone");
      await expect(gone).toBeVisible({ timeout: 15_000 });
      expect(amounts(await gone.innerText())).toEqual([now]);
      expect(amounts(await openOrder(till.page).innerText())).not.toContain(less);
      await gone.scrollIntoViewIfNeeded();
      await fits(till.page);
      await shot(till.page, SPEC, `${language}-3a-till-cancelled`);
      await expect.poll(async () => (await cardNow(shop, phone)).rewardsReady).toBe(1);
      expect((await cardNow(shop, phone)).held ?? null).toBeNull();

      const card = guest.page.locator("#cart-orders");
      await said(card).toContain(words.off);
      await card.scrollIntoViewIfNeeded();
      await shot(guest.page, SPEC, `${language}-3b-guest-cancelled`);
      expect(amounts(await card.innerText()), "no gift total left on the guest's card").not.toContain(less);
      await card.getByRole("button", { name: words.close, exact: true }).click();
      await said(guest.page.locator("#cart-stamps")).toContain(words.ready);
      await reopen(guest.page);
      await tab(guest.page, 2).click();
      await closeFilm(guest.page, 1_500);
      await said(guest.page.locator("#cart-stamps")).toContain(words.ready);
      // "Your last order" is the one place the empty cart still names a total: the one before the gift
      await said(guest.page.locator("#page-cart .last-row, #page-cart .bill-head")).toContain(now.toFixed(2));
      expect(amounts(await guest.page.locator("#page-cart").innerText())).not.toContain(less);
      await shot(guest.page, SPEC, `${language}-3c-guest-reloaded`);

      const owner = await ownerContext.newPage();
      shop.watched.see(owner, "owner");
      await openOwner(owner, ownerRoute(shop.cafe, "order-history"));
      if (language === "ar") {
        await owner.evaluate(() => localStorage.setItem("nextap.owner.locale", "ar"));
        await owner.reload();
      }
      const rows = owner.locator("[data-help='tour.orders.list'] > li").filter({ hasText: "Mona" });
      await expect(rows.first()).toBeVisible({ timeout: 20_000 });
      const row = rows.filter({ hasText: language === "ar" ? /ملغ|أُلغ/ : /ancel/ });
      await expect(row).toHaveCount(1);
      await row.locator("button[aria-expanded]").click();
      await said(row).toContain(now.toFixed(2));
      expect(amounts(await row.innerText())).not.toContain(less);
      await fits(owner);
      await shot(owner, SPEC, `${language}-3d-owner-history`);
      shop.watched.check();
    } finally {
      await ownerContext.close().catch(() => {});
      await guest.context.close().catch(() => {});
      await till.context.close().catch(() => {});
      await boss.context.close().catch(() => {});
      await shop.sink.close();
    }
  });

  test(`J13.4 a second browser gets the code with the number and PIN, and uses the gift in a cart order (${language})`, async ({ browser, request }) => {
    test.setTimeout(240_000);
    const shop = await giftShop(request, language), phone = await readyCustomer(request, shop);
    const other = await customerPhone(browser, shop, { who: "second browser" });
    const till = await tillPhone(browser, request, shop);
    const page = other.page;
    try {
      // this browser knows nothing of the card until it sends an order with the number
      const first = await orderFromCart(page, shop, { table: "6", name: "Mona", phone });
      const confirmed = await shop.setup.post(`/orders/${first}`, { action: "done", stamp: {} });
      expect(confirmed.status, confirmed.text).toBeLessThan(300);
      await reopen(page);
      await tab(page, 2).click();
      await closeFilm(page, 15_000);
      await received(page);
      const free = page.locator("#cart-stamps .gift-help");
      await expect(free).toHaveText(words.free, { timeout: 20_000 });
      await expect(page.locator("#cart-stamps .cart-code")).toHaveCount(0);
      await free.scrollIntoViewIfNeeded();
      await free.click();
      const window_ = page.locator("#gift-help[open]");
      await expect(window_.locator("input[name=phone]")).toBeVisible();
      await page.waitForTimeout(700);
      await fits(page, "#gift-help");
      await shot(page, SPEC, `${language}-4a-number-and-pin`);
      await page.setViewportSize(NARROW);
      await page.waitForTimeout(500);
      await fits(page, "#gift-help");
      await shot(page, SPEC, `${language}-4a-number-and-pin-320`);
      await page.setViewportSize(MOBILE);
      await typePin(page, "#gift-help", { phone, pin: PIN });
      await said(window_.locator(".pin-say").last()).toContain(words.got);
      await window_.locator(".pay-btn[data-md-close]").click();
      await expect(page.locator("#gift-help[open]")).toHaveCount(0);
      const code = page.locator("#cart-stamps .cart-code");
      await expect(code).toHaveText(words.code, { timeout: 15_000 });
      await code.scrollIntoViewIfNeeded();
      await shot(page, SPEC, `${language}-4b-show-my-code`);
      await code.click();
      const film = page.locator('[role="dialog"][data-at]');
      await expect(film).toHaveAttribute("data-at", "done", { timeout: 30_000 });
      await shot(page, SPEC, `${language}-4c-code`);
      await closeFilm(page);

      await addItem(page, ITEM[language]);
      await tab(page, 2).click();
      const line = page.locator(".gl");
      await said(line).toContain(words.use);
      const full = Number(await page.locator("#cart-summary .cart-sum-total flow-number").getAttribute("value"));
      await line.locator("[data-gl=on]").click();
      await said(line).toContain(words.on);
      await expect.poll(async () => Number(await page.locator("#cart-summary .cart-sum-total flow-number").getAttribute("value"))).toBeLessThan(full);
      const less = Number(await page.locator("#cart-summary .cart-sum-total flow-number").getAttribute("value"));
      await line.scrollIntoViewIfNeeded();
      await page.waitForTimeout(800);
      await fits(page);
      await shot(page, SPEC, `${language}-4d-gift-on-bill`);
      const withGift = await orderFromCart(page, shop, { table: "4", name: "Mona", phone, item: false });
      await ringAtTill(till.page, shop, withGift);
      // the order as it was sent is written in the café's language, not the guest's
      await expect(till.page.getByTestId("ring-order")).toContainText("Half price order");
      await shot(till.page, SPEC, `${language}-4e-till-rings`);
      await till.page.getByTestId("ring-confirm").click();
      await expect(till.page.getByRole("alertdialog")).toBeHidden();
      await expect.poll(async () => { const card = await cardNow(shop, phone); return [card.rewardsReady, card.rewardsRedeemed]; }, { timeout: 20_000 }).toEqual([0, 1]);
      await orderTab(till.page, "making").click();
      await openOrder(till.page).getByRole("button", { name: words.details }).click();
      await said(openOrder(till.page)).toContain(less.toFixed(2));
      // the order already has its gift, so the cashier is not offered one for it
      await expect(till.page.getByTestId("use-gift")).toHaveCount(0);
      await openOrder(till.page).getByText(language === "ar" ? "الإجمالي" : "Total", { exact: true }).scrollIntoViewIfNeeded();
      await shot(till.page, SPEC, `${language}-4f-till-used`);
      shop.watched.check();
    } finally {
      await other.context.close().catch(() => {});
      await till.context.close().catch(() => {});
      await shop.sink.close();
    }
  });

  test(`J13.4b a browser that keeps nothing gets the gift from "Have a gift?" under the empty cart, at 390 and 320 (${language})`, async ({ browser, request }) => {
    test.setTimeout(240_000);
    const shop = await giftShop(request, language), phone = await readyCustomer(request, shop);
    for (const size of [MOBILE, NARROW]) {
      const fresh = await customerPhone(browser, shop, { who: `fresh browser ${size.width}`, width: size.width });
      const page = fresh.page, fetched: string[] = [];
      page.on("request", (asked) => { if (/\/(gift-help|pin-card|pin-kit)[.-]/.test(asked.url())) fetched.push(asked.url()); });
      try {
        await tab(page, 2).click();
        const link = page.locator("#cart-items .cart-have");
        await expect(link).toHaveText(words.have, { timeout: 20_000 });
        await link.scrollIntoViewIfNeeded();
        expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        await page.waitForTimeout(800);
        await fits(page);
        await shot(page, SPEC, `${language}-4g-link-${size.width}`);
        expect(fetched, "nothing is downloaded before the tap").toEqual([]);
        await link.click();
        const window_ = page.locator("#gift-help[open]");
        await expect(window_.locator("input[name=phone]")).toBeVisible({ timeout: 15_000 });
        await page.waitForTimeout(700);
        await fits(page, "#gift-help");
        await shot(page, SPEC, `${language}-4h-window-${size.width}`);
        // closed with nothing done, the tap comes back to the link
        await window_.locator(".sheet-close").click();
        await expect(page.locator("#gift-help[open]")).toHaveCount(0);
        await expect(link).toBeFocused();
        await link.click();
        await typePin(page, "#gift-help", { phone, pin: PIN });
        await said(window_.locator(".pin-say").last()).toContain(words.got);
        await window_.locator(".pay-btn[data-md-close]").click();
        await expect(page.locator("#gift-help[open]")).toHaveCount(0);
        // the stamps card is there with no reload, and the link is gone
        const code = page.locator("#cart-stamps .cart-code");
        await expect(code).toHaveText(words.code, { timeout: 15_000 });
        await expect(code).toBeFocused();
        await expect(link).toBeHidden();
        await code.click();
        await expect(page.locator('[role="dialog"][data-at]')).toHaveAttribute("data-at", "done", { timeout: 30_000 });
        await shot(page, SPEC, `${language}-4i-code-${size.width}`);
        await closeFilm(page);
        shop.watched.check();
      } finally {
        await fresh.context.close().catch(() => {});
      }
    }
    await shop.sink.close();
  });
}
