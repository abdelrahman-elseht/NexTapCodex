// Job 7 product calls 3 and 14 (Dec 16). 3: an open cart re-prices itself when a happy hour starts or ends, on the
// 30-second timer it already ran for the pickup time, and paints only when the amounts changed (light on weak phones).
// 14: delivery shows an optional name field, and a written name goes on the receipt and in the WhatsApp text.
// Covers cart-order.js run as the page runs it, and cart.js's wiring read from its source; excludes a real phone.
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";

const dir = new URL("../../workers/phase1-foundation/public/profile-assets/", import.meta.url);
const context = createContext({ URL });
runInContext(readFileSync(new URL("profile-cart-routing.js", dir), "utf8"), context);
runInContext(readFileSync(new URL("site/cart-order.js", dir), "utf8"), context);
const order = (context as unknown as { SiteCartOrder: {
  amounts(lines: unknown[], charges: unknown, modeId: string, now: Date): unknown;
  orderMessage(input: Record<string, unknown>): string;
} }).SiteCartOrder;
const cart = readFileSync(new URL("site/cart.js", dir), "utf8");

describe("open cart re-prices at a happy hour edge", () => {
  const lines = [{ productId: "latte", priceMinor: 5000, qty: 2 }];
  const charges = { deals: [{ id: "hh", on: true, kind: "order_off", pct: 20, hours: [17 * 60, 19 * 60] }] };
  const at = (h: number, m: number) => new Date(2026, 11, 16, h, m);
  const key = (now: Date) => JSON.stringify(order.amounts(lines, charges, "pickup", now));

  it("the amounts the timer compares change when the offer starts and ends, and stay the same in between", () => {
    expect(key(at(16, 59))).not.toBe(key(at(17, 0)));
    expect(key(at(17, 0))).toBe(key(at(18, 30)));
    expect(key(at(18, 59))).not.toBe(key(at(19, 0)));
  });

  it("cart.js repaints from the existing 30-second timer only when they changed", () => {
    expect(cart).toContain("setInterval(refreshPickup, 30000)");
    expect(cart).toMatch(/const refreshPickup = \(\) => \{\s+if \(document\.hidden\) return;\s+if \(ITEMS\.length && JSON\.stringify\(orderAmounts\(mode\)\) !== priced\) paintOrder\(\);/);
    expect(cart).toMatch(/const computed = orderAmounts\(mode\), rows = [^\n]+\n\s+priced = JSON\.stringify\(computed\);/);
  });
});

describe("optional name on the delivery form", () => {
  it("the delivery card has a name field marked optional, and delivery still needs only the address and building", () => {
    const delivery = cart.slice(cart.indexOf("T.deliveryTitle"), cart.indexOf("T.pickupTitle"));
    expect(delivery).toContain("${field('name', 'user').replace('</label>', ` <span class=\"cart-small\">${SiteCopy.t('(optional)')}</span></label>`)}");
    const required = cart.slice(cart.indexOf("delivery: ["), cart.indexOf("pickup: ["));
    expect(required).not.toContain("key: 'name'");
  });

  it("a written name is kept for every order type, and the WhatsApp text of a delivery carries it", () => {
    expect(cart).toContain("const name = details.name.trim();");
    const text = order.orderMessage({ language: "en", modeId: "delivery", details: "12 Nile St", name: "Mona", orderNo: "NS-1", items: [], rows: { deals: [] }, totalMinor: 0, currency: "EGP", words: {} });
    expect(text).toContain("Name: Mona");
    const none = order.orderMessage({ language: "en", modeId: "delivery", details: "12 Nile St", orderNo: "NS-1", items: [], rows: { deals: [] }, totalMinor: 0, currency: "EGP", words: {} });
    expect(none).not.toContain("Name:");
  });
});
