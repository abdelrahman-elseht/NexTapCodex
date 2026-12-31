// Covers the loyalty gift in the owner app and at the counter: what a pick or the "A discount" form saves and its name in both languages, the gift's
// lines on the program's page, and what staff read about a gift on an order (Confirm, the card, the push). Rendered to markup; the
// Worker's own checks are tests/unit/gift-pricing.test.ts and phase1-loyalty-gift*.test.ts.
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { validateGift, type SavedGift } from "@/workers/phase1-foundation/src/domain/loyalty-gift";
import { CardPanel } from "@/apps/owner/screens/counter/card-panel";
import type { CounterState, Program } from "@/apps/owner/screens/counter/counter-api";
import { noticeText, serious } from "@/apps/owner/screens/counter/orders/notice-text";
import type { Stamps } from "@/apps/owner/screens/counter/use-stamps";
import type { Menu } from "@/apps/owner/screens/loyalty-parts/free-item";
import { FreeItem } from "@/apps/owner/screens/loyalty-parts/free-pages";
import { GiftDiscount } from "@/apps/owner/screens/loyalty-parts/gift-discount";
import { categoryGift, formOf, formOfKind, giftOf, isPlain, itemGift, offerMenu, onOrders, WORDS_ONLY, type GiftForm, type GiftPick } from "@/apps/owner/screens/loyalty-parts/gift-model";
import { programOf } from "@/apps/owner/screens/loyalty-parts/use-program-save";
import { OrderWarnings } from "@/apps/owner/screens/order-card-parts";
import { lostGiftText, readConfirm } from "@/apps/owner/screens/order-stamp";
import type { PagerOrder } from "@/apps/owner/screens/pager-order";

const product = (id: string, en: string, ar: string, priceMinor: number) => ({ id, title: { en, ar }, priceMinor, categoryIds: ["hot"], visible: true });
const menu = { categories: [{ id: "hot", title: { en: "Hot drinks", ar: "مشروبات ساخنة" } }], products: [product("latte", "Latte", "لاتيه", 5000), product("cake", "Cake", "كيك", 8000)],
  currency: "EGP", units: { en: "EGP", ar: "ج.م" } } as unknown as Menu;
const items = offerMenu(menu);
const program: Program = { enabled: true, stampsNeeded: 5, rewardEn: "A free Latte", rewardAr: "لاتيه هدية", cooldownMinutes: 0, cashierDailyCap: 100, undoMinutes: 10, lineMode: "default", lineEn: "", lineAr: "" };
const saves = (form: GiftForm, locale: "en" | "ar" = "en") => { const made = giftOf(form, items, menu.units!, locale); if (typeof made === "string") throw new Error(made); return made; };
/** What the Worker would save must be what the form made: it refuses any key it does not know. */
const accepted = (pick: GiftPick) => { expect(validateGift(JSON.parse(JSON.stringify(pick.gift)))).toEqual(JSON.parse(JSON.stringify(pick.gift))); return pick; };

describe("what the owner's pick saves", () => {
  it("an item or a category is one free, which customers can use in their order", () => {
    for (const gift of [itemGift("latte"), categoryGift("hot")]) { expect(validateGift(gift)).toEqual(gift); expect(onOrders(gift) && isPlain(gift)).toBe(true); }
    expect(onOrders(WORDS_ONLY)).toBe(false);
    expect(onOrders(null)).toBe(false);
  });

  it("each kind of discount is taken by the Worker, with a name in both languages", () => {
    const money = formOfKind("money");
    expect(accepted(saves({ ...money, draft: { ...money.draft, off: "10" }, max: "50" }))).toMatchObject({ rewardEn: "10% off an order", rewardAr: "خصم 10% على طلب", gift: { deal: { kind: "order_off", pct: 10 }, maxMinor: 5000 } });
    expect(accepted(saves({ ...money, draft: { ...money.draft, offBy: "amount", off: "50", min: "200" }, max: "9" }))).toMatchObject({ rewardEn: expect.stringContaining("off an order from"), gift: { deal: { amountMinor: 5000, minSubtotalMinor: 20000 } } });
    expect(accepted(saves(formOfKind("delivery")))).toMatchObject({ rewardEn: "Free delivery", rewardAr: "توصيل مجاني", gift: { deal: { kind: "free_delivery" } } });
    const buy = formOfKind("buy");
    expect(accepted(saves({ ...buy, draft: { ...buy.draft, scope: "items", productIds: ["latte"], other: true, freeScope: "items", freeIds: ["cake"] } }))).toMatchObject({ rewardEn: "Buy 1 Latte, get 1 Cake free", rewardAr: "اشترِ 1 لاتيه واحصل على 1 كيك مجانًا",
      gift: { deal: { kind: "buy_get", buy: 1, get: 1, productIds: ["latte"], freeIds: ["cake"] } } });
    const percent = formOfKind("percent");
    expect(accepted(saves({ ...percent, draft: { ...percent.draft, scope: "items", productIds: ["cake"] }, alone: true }))).toMatchObject({ rewardEn: "50% off Cake", gift: { deal: { buy: 0, get: 1, pct: 50 }, alone: true } });
    expect(accepted(saves({ ...formOfKind("combo"), ids: ["latte", "cake"], price: "100" }))).toMatchObject({ rewardEn: "Latte + Cake for 100 EGP", rewardAr: "لاتيه + كيك بسعر 100 ج.م", gift: { kind: "combo", ids: ["latte", "cake"], priceMinor: 10000 } });
  });

  it("says what is missing, and a name never passes 60 letters", () => {
    expect(giftOf(formOfKind(null), items, menu.units!, "en")).toBe("Pick one.");
    expect(giftOf({ ...formOfKind("combo"), ids: ["latte"], price: "100" }, items, menu.units!, "en")).toBe("Pick 2 to 6 items.");
    expect(giftOf({ ...formOfKind("combo"), ids: ["latte", "cake"], price: "" }, items, menu.units!, "ar")).toBe("أدخل سعرًا أكبر من 0.");
    const long = offerMenu({ ...menu, products: [product("latte", "Iced vanilla oat cloud latte with an extra shot", "آيس لاتيه بالفانيليا وحليب الشوفان", 5000), product("cake", "Chocolate fudge cake with ice cream", "كيك", 8000)] as never });
    const made = giftOf({ ...formOfKind("combo"), ids: ["latte", "cake"], price: "100" }, long, menu.units!, "en") as GiftPick;
    expect(made.rewardEn).toBe("2 items together for 100 EGP");
    expect(made.rewardAr.length).toBeLessThanOrEqual(60);
  });

  it("opens a saved gift as it was typed", () => {
    for (const form of [{ ...formOfKind("money"), max: "50" }, { ...formOfKind("combo"), ids: ["latte", "cake"], price: "100", alone: true }, formOfKind("delivery")]) {
      const pick = saves(form.kind === "money" ? { ...form, draft: { ...form.draft, off: "10" } } : form);
      expect(saves(formOf({ v: 1, ...pick.gift, items: [] } as unknown as SavedGift))).toEqual(pick);
    }
    expect(formOf(itemGift("latte")).kind).toBeNull();
  });

  it("reads the gift beside the program, and none from an older Worker", () => {
    expect(programOf({ program, gift: itemGift("latte") }).gift).toEqual(itemGift("latte"));
    expect(programOf({ program }).gift).toBeNull();
  });
});

describe("the gift on the owner's pages", () => {
  const page = (change: Partial<Program>, locale: "en" | "ar" = "en") => renderToStaticMarkup(<FreeItem businessId="b" pageId="p" locale={locale} program={{ ...program, ...change }} state="idle" menu={menu} retry={() => undefined} save={() => undefined} openView={() => undefined} />);

  it("offers one press to let customers use a free item picked before", () => {
    expect(page({ gift: null })).toContain("Let customers use it in their order");
    expect(page({ gift: null }, "ar")).toContain("اسمح للعميل باستخدامها في طلبه");
    const works = page({ gift: itemGift("latte") });
    expect(works).toContain("Customers use it in their order by themselves");
    expect(works).toContain("Works together with your offers");
    expect(works).not.toContain("Let customers use it");
    // words of the owner's own name nothing on the menu: staff give it
    const words = page({ rewardEn: "A surprise", rewardAr: "مفاجأة", gift: WORDS_ONLY });
    expect(words).toContain("Customers show its code to the cashier.");
    expect(words).not.toContain("Let customers use it");
  });

  it("asks only what the kind of discount needs", () => {
    const form = (gift: Program["gift"], locale: "en" | "ar" = "en") => renderToStaticMarkup(<GiftDiscount locale={locale} gift={gift} menu={menu} onPick={() => undefined} />);
    expect(form(null)).not.toContain("gift-off");
    const money = form({ kind: "deal", deal: { kind: "order_off", pct: 10 } });
    for (const id of ["gift-off", "gift-min", "gift-max"]) expect(money).toContain(id);
    expect(money).toContain("10% off an order");
    expect(form({ kind: "deal", deal: { kind: "free_delivery" } })).not.toContain("gift-max");
    expect(form({ kind: "combo", ids: ["latte", "cake"], priceMinor: 10000 }, "ar")).toContain("لاتيه + كيك بسعر 100 ج.م");
  });
});

describe("what staff read about a gift on an order", () => {
  const lost = { state: "lost", en: "A free latte", ar: "لاتيه مجاني", totalMinor: 14300, currency: "EGP" } as const;
  const order: PagerOrder = { id: "00000000-0000-4000-8000-000000000001", table: "4", name: "Sara", items: [{ n: "Latte", q: 1 }], note: "", truncated: 0, receivedAt: Date.now() };

  it("a gift given elsewhere before Confirm changes what they charge, and says so", () => {
    expect(readConfirm({ gift: lost }, false)).toEqual({ gift: lost });
    expect(lostGiftText(lost, false)).toMatch(/^The gift was already used, so it does not count on this order\. Charge .*143/);
    expect(lostGiftText(lost, true)).toMatch(/^الهدية استُخدمت من قبل، فلا تُحسب في هذا الطلب\. حصّل .*١٤٣/);
    expect(lostGiftText({ ...lost, state: "used" }, false)).toBe("");
    expect(renderToStaticMarkup(<OrderWarnings order={order} ar={false} gift={lost} />)).toContain("gift-lost");
    const notice = { kind: "gift_lost", gift: lost, order } as unknown as Parameters<typeof noticeText>[0];
    expect(serious(notice)).toBe(true);
    expect(noticeText(notice, false)).toContain("Charge");
  });

  it("a gift that was asked for and gone is on the order's card", () => {
    expect(renderToStaticMarkup(<OrderWarnings order={{ ...order, gift: "missed" }} ar={false} />)).toContain("The total is without it.");
    expect(renderToStaticMarkup(<OrderWarnings order={{ ...order, gift: "used" }} ar={false} />)).toBe("");
  });

  it("a gift a waiting order holds is not given at the counter too", () => {
    const card = { last3: "678", firstName: "Sara", stamps: 5, stampsNeeded: 5, rewardsReady: 1, rewardsRedeemed: 0, lastStampAt: null };
    const panel = (change: object) => {
      const stamps = { tr: (en: string) => en, reward: "A free latte", card: { ...card, ...change }, minimumMinor: 0, meetsMin: true, busy: false, needsMin: false, minPart: "", waitUntil: null, confirming: false, editingName: false, firstName: "", done: null, run: async () => undefined, orderName: "", sameCustomer: false } as unknown as Stamps;
      // a manager: a cashier gets no Give by the number alone (cashier-gift.test.tsx)
      return renderToStaticMarkup(<CardPanel ar={false} state={{ program, cashiers: [{ id: "m", name: "M", role: "manager" }], signedIn: { id: "m", name: "M" } } as unknown as CounterState} stamps={stamps} found={{ phone: "01012345678", last3: "678" } as never} />);
    };
    expect(panel({})).toMatch(/Give/);
    const held = panel({ held: { t: "7", n: "Sara", a: Date.now() } });
    expect(held).toContain("the order of table 7");
    expect(held).not.toMatch(/>[^<]*Give [^<]*</);
  });

  it("the notification keeps the gift with the order on the phone, and six offers", async () => {
    const handlers: Record<string, (event: Record<string, unknown>) => void> = {}, kept: unknown[] = [];
    const self = { addEventListener: (name: string, handler: (event: Record<string, unknown>) => void) => { handlers[name] = handler; }, location: { origin: "https://owner.example" }, navigator: { language: "en" },
      registration: { showNotification: async (_title: string, options?: { data?: { order?: unknown } }) => { kept.push(options!.data!.order); } }, clients: { matchAll: async () => [], openWindow: async () => undefined } };
    runInNewContext(readFileSync("apps/owner/public/pager-sw.js", "utf8"), { self, caches: {}, fetch, Request, Response, URL, TextEncoder, btoa, MessageChannel, setTimeout, clearTimeout });
    const push = async (payload: object) => { let work: Promise<unknown> = Promise.resolve(); handlers.push!({ data: { json: () => ({ table: "4", items: [{ q: 1, n: "Latte" }], b: "biz", p: "page", o: order.id, ...payload }) }, waitUntil: (one: Promise<unknown>) => { work = one; } }); await work; };
    await push({ gf: 1, of: ["A free latte", "a", "b", "c", "d", "e", "f"] });
    await push({ gf: 2 });
    await push({});
    expect(kept.map((one) => (one as PagerOrder).gift)).toEqual(["used", "missed", undefined]);
    expect((kept[0] as PagerOrder).offers).toHaveLength(6);
  });
});
