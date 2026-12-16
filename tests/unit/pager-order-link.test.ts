// Owns reading a pager order from the owner app address (`#order=`); excludes the service worker and the card's layout.
import { describe, expect, it } from "vitest";
import { cleanPagerOrder, pushLate, readPagerOrder } from "../../apps/owner/screens/pager-order";

const encode = (value: unknown) => `#order=${Buffer.from(JSON.stringify(value)).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;

describe("pager order link", () => {
  it("reads the order a notification tap carries", () => {
    const order = readPagerOrder(encode({ table: "7", name: "كريم", items: [{ n: "Tea", q: 2, o: ["Mint"] }], note: "no sugar", truncated: 0, receivedAt: 1 }));
    expect(order).toEqual({ table: "7", name: "كريم", items: [{ n: "Tea", q: 2, o: ["Mint"] }], note: "no sugar", truncated: 0, receivedAt: 1 });
  });
  it("ignores anything that is not an order", () => {
    expect(readPagerOrder("")).toBeNull();
    expect(readPagerOrder("#order=%%%")).toBeNull();
    expect(readPagerOrder("#other=abc")).toBeNull();
  });
  it("keeps odd values within bounds", () => {
    const order = readPagerOrder(encode({ table: 5, items: [{ n: "x".repeat(500), q: -3 }, "bad"], truncated: 999 }));
    expect(order).toMatchObject({ table: "", items: [{ n: "x".repeat(120), q: 1 }], truncated: 40 });
  });

  it("keeps a well-formed order id and the spam flag, and drops anything else", () => {
    const id = "0d4b7c1e-2f3a-4b5c-8d6e-7f8091a2b3c4";
    expect(readPagerOrder(encode({ table: "7", items: [], id, flagged: true }))).toMatchObject({ id, flagged: true });
    const odd = readPagerOrder(encode({ table: "7", items: [], id: "../x", flagged: "yes" }))!;
    expect(odd.id).toBeUndefined(); expect(odd.flagged).toBeUndefined();
  });

  it("keeps the repeat flag only when it is true", () => {
    const order = { table: "7", items: [] };
    expect(cleanPagerOrder({ ...order, repeat: true })).toHaveProperty("repeat", true);
    expect(cleanPagerOrder(order)).not.toHaveProperty("repeat");
    expect(cleanPagerOrder({ ...order, offers: ["Free delivery -25.00 EGP", 3, ""] })).toHaveProperty("offers", ["Free delivery -25.00 EGP"]);
    expect(cleanPagerOrder(order)).not.toHaveProperty("offers");
    for (const repeat of [false, 1, "true", null]) {
      expect(cleanPagerOrder({ ...order, repeat })).not.toHaveProperty("repeat");
    }
  });

  it("keeps a priced order's line prices, the lines the menu no longer offers, the offer amounts and the totals, within bounds", () => {
    const order = cleanPagerOrder({ table: "4", items: [{ n: "Mint tea", q: 2, p: 6000 }, { n: "Cake", q: 1, x: "sold_out", p: 4500 }, { n: "Odd", q: 1, p: -5, x: "free" }],
      offers: ["Discount 10%"], offerMinors: [600], prices: { subtotal: 6000, service: 648, tax: 830, delivery: 0, total: 6878, currency: "EGP" } });
    expect(order.items).toEqual([{ n: "Mint tea", q: 2, p: 6000 }, { n: "Cake", q: 1, x: "sold_out" }, { n: "Odd", q: 1 }]);
    expect(order).toMatchObject({ offerMinors: [600], prices: { total: 6878, currency: "EGP" } });
    const odd = cleanPagerOrder({ table: "4", items: [], offers: ["A", "B"], offerMinors: [1], prices: { subtotal: 1, service: 0, tax: 0, delivery: 0, total: 1.5, currency: "egp" } });
    expect(odd).not.toHaveProperty("offerMinors");
    expect(odd).not.toHaveProperty("prices");
  });

  it("keeps when the push reached the phone, and says so only when it came 30 seconds or more after the server sent it", () => {
    const sent = 1_765_000_000_000;
    expect(cleanPagerOrder({ table: "4", items: [], receivedAt: sent, arrivedAt: sent + 95_000 })).toMatchObject({ receivedAt: sent, arrivedAt: sent + 95_000 });
    expect(cleanPagerOrder({ table: "4", items: [], receivedAt: sent, arrivedAt: "late" })).not.toHaveProperty("arrivedAt");
    expect(pushLate({ receivedAt: sent, arrivedAt: sent + 95_000 })).toBe(95);
    expect(pushLate({ receivedAt: sent, arrivedAt: sent + 4_000 })).toBeNull();
    expect(pushLate({ receivedAt: sent })).toBeNull();
  });
});
