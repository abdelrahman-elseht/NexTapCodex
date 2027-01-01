// The staff app's side of a customer's gift on an order (apps/owner/order-gift/): the order read with it in each state, what
// the card check and the live connection leave in the store, an older answer dropped, and words for every refusal in both
// languages with no hint of a PIN or an email.
import { describe, expect, it } from "vitest";
import { giftedOrder, giftMark, orderGiftNow, readGift, setOrderGift, type GiftOnOrder } from "@/apps/owner/order-gift/store";
import { giftReason } from "@/apps/owner/order-gift/words";
import { madeCalls } from "@/apps/owner/screens/order-made";
import { problem } from "@/apps/owner/screens/counter/problem";
import type { PagerOrder } from "@/apps/owner/screens/pager-order";
import { readStaffMessage } from "@/apps/owner/unrung/state";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const order = (total: number, more: Partial<PagerOrder> = {}): PagerOrder => ({ id: id(1), table: "4", name: "", items: [], note: "", truncated: 0, receivedAt: 0,
  prices: { subtotal: total, service: 0, tax: 0, delivery: 0, total, currency: "EGP" }, ...more });
const gift = (state: GiftOnOrder["state"], totalMinor: number): GiftOnOrder => ({ en: "Free coffee", ar: "قهوة مجانية", totalMinor, currency: "EGP", state });

describe("an order read with its gift", () => {
  it("takes the new total and names the gift where the copy does not have it yet", () => {
    for (const state of ["held", "used"] as const) {
      const shown = giftedOrder(order(20000), gift(state, 17000));
      expect(shown.prices!.total).toBe(17000);
      expect(shown.gifted).toEqual({ en: "Free coffee", ar: "قهوة مجانية", off: 3000 });
    }
    const already = order(17000);
    expect(giftedOrder(already, gift("held", 17000))).toBe(already);
  });

  it("keeps the order's own total when cancelled, and restores the old one from a copy that had the gift", () => {
    const own = order(20000);
    expect(giftedOrder(own, gift("held", 17000), true)).toBe(own);
    expect(giftedOrder(own, gift("back", 20000))).toBe(own);
    const had = order(17000, { offers: ["Gift: Free coffee", "Lunch"], offerMinors: [3000, 500], prices: { subtotal: 20500, service: 0, tax: 0, delivery: 0, total: 17000, currency: "EGP" } });
    for (const state of ["back", "lost"] as const) {
      const shown = giftedOrder(had, gift(state, 20000));
      expect([shown.prices!.total, shown.prices!.subtotal, shown.offers, shown.offerMinors]).toEqual([20000, 20500, ["Lunch"], [500]]);
    }
  });

  it("takes off only the friend's gift that was lost when two gifts on the order have one name", () => {
    const both = order(16500, { offers: ["Gift: Half off", "Gift: Half off", "Lunch"], offerMinors: [10000, 5000, 500], prices: { subtotal: 30500, service: 0, tax: 1500, delivery: 0, total: 16500, currency: "EGP" } });
    const shown = giftedOrder(both, { ...gift("lost", 22000), en: "Half off", service: 0, tax: 2000, at: [1] });
    expect([shown.offers, shown.offerMinors, shown.prices!.tax, shown.prices!.total]).toEqual([["Gift: Half off", "Lunch"], [10000, 500], 2000, 22000]);
  });

  it("puts a copy that had the gift back as the order was: its lines, charges and total", () => {
    // as the app has it from a push or the history: the subtotal is before offers, the gift is a labelled offer line, tax is on what is left
    const had = order(8800, { offers: ["Gift: Free coffee", "Lunch"], offerMinors: [5000, 500], prices: { subtotal: 13500, service: 0, tax: 800, delivery: 0, total: 8800, currency: "EGP" } });
    const shown = giftedOrder(had, { ...gift("back", 14300), service: 0, tax: 1300 }, true);
    expect([shown.prices, shown.offers, shown.offerMinors]).toEqual([{ subtotal: 13500, service: 0, tax: 1300, delivery: 0, total: 14300, currency: "EGP" }, ["Lunch"], [500]]);
    const arabic = giftedOrder({ ...had, offers: ["هدية: قهوة مجانية", "Lunch"] }, gift("back", 14300), true);
    expect(arabic.offers).toEqual(["Lunch"]);
    // an older Worker names no charges: the copy's own stay
    expect(arabic.prices!.tax).toBe(800);
    expect(readGift({ gift: { ...gift("back", 14300), service: 0, tax: 1300 } }).gift).toMatchObject({ service: 0, tax: 1300 });
  });

  it("takes nothing off a cancelled order the server already gives at its full total", () => {
    // the history's copy of a cancelled order (the gift already gone from it) with the word that the gift went back, or one not heard yet
    const full = order(20000, { offers: ["Lunch"], offerMinors: [500] });
    for (const heard of [gift("back", 20000), gift("lost", 20000), gift("held", 17000), gift("used", 17000)]) {
      expect(giftedOrder(full, heard, true)).toBe(full);
    }
    // a copy that had the gift is put back once: reading the result again changes nothing
    const once = giftedOrder(order(17000, { offers: ["Gift: Free coffee"], offerMinors: [3000] }), gift("back", 20000), true);
    expect([once.prices!.total, once.offers]).toEqual([20000, []]);
    expect(giftedOrder(once, gift("back", 20000), true)).toBe(once);
  });

  it("leaves an unpriced order, or one in another currency, as it is", () => {
    const bare = order(20000, { prices: undefined } as unknown as Partial<PagerOrder>);
    expect(giftedOrder(bare, gift("held", 1))).toBe(bare);
    const own = order(20000);
    expect(giftedOrder(own, { ...gift("held", 1), currency: "USD" })).toBe(own);
  });
});

describe("what is heard of an order's gift", () => {
  const post = (answer: unknown) => madeCalls("/orders", () => Promise.resolve({ data: answer }));
  const held = { en: "a", ar: "b", totalMinor: 1, currency: "EGP", state: "held" };

  it("replaces both fields from the card check of a waiting or confirmed order only", async () => {
    await post({ order: { state: "waiting", gift: held } }).check!(id(2));
    expect(orderGiftNow(id(2)).gift?.state).toBe("held");
    await post({ order: { state: "cancelled" } }).check!(id(2));
    expect(orderGiftNow(id(2)).gift?.state).toBe("held");
    await post({ order: { state: "confirmed" } }).check!(id(2));
    expect(orderGiftNow(id(2))).toEqual({});
  });

  it("takes the gift a cancelled or ignored order's card check names, and keeps what was heard when it names none", async () => {
    const back = { en: "a", ar: "b", totalMinor: 2, currency: "EGP", state: "back" };
    for (const [n, state] of [[5, "cancelled"], [6, "ignored"]] as const) {
      setOrderGift(id(n), { gift: held });
      await post({ order: { state } }).check!(id(n));
      expect(orderGiftNow(id(n)).gift?.state).toBe("held");
      await post({ order: { state, gift: back } }).check!(id(n));
      expect(orderGiftNow(id(n)).gift).toEqual(back);
    }
  });

  it("drops an answer asked before a newer word", () => {
    const since = giftMark(id(3));
    setOrderGift(id(3), { gift: held });
    setOrderGift(id(3), {}, since);
    expect(orderGiftNow(id(3)).gift?.totalMinor).toBe(1);
  });

  it("reads the live message, and ignores fields it does not know or that are broken", () => {
    const message = readStaffMessage(JSON.stringify({ type: "gift", id: id(4), gift: held }));
    expect(message).toMatchObject({ type: "gift", id: id(4), gift: held });
    expect(readGift({ gift: { ...held, state: "other" }, giftAsk: { state: "waiting" }, extra: 1 })).toEqual({});
  });
});

describe("the words", () => {
  const codes = ["off", "order_not_found", "order_cancelled", "order_ignored", "order_closed", "too_old", "group_order", "has_gift", "no_number", "no_card", "no_gift", "held",
    "earned_here", "stamp_pending", "by_hand", "unpriced", "rules_changed", "no_effect", "prices_changed", "gift_failed", "customer_needed", "card_code_invalid"];

  it("has its own line for every code in both languages, with no PIN or email in it", () => {
    for (const ar of [false, true]) {
      const lines = codes.map((code) => giftReason(code, ar));
      expect(new Set(lines).size).toBe(codes.length);
      expect(lines).not.toContain(giftReason("unknown", ar));
      for (const line of lines) expect(line).not.toMatch(/PIN|email|رقم.*سري|بريد/i);
    }
  });

  it("tells a cashier refused by number to use the customer's code or a manager", () => {
    const answer = { ok: false as const, status: 403, error: "customer_needed", body: {} };
    expect(problem(answer, false, "coffee")).toBe("Scan the code on the customer's phone, or ask a manager.");
    expect(problem(answer, true, "قهوة")).toBe("امسح الكود على هاتف العميل، أو اطلب من المدير.");
  });
});
