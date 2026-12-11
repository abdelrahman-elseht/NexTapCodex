// Owns reading a pager order from the owner app address (`#order=`); excludes the service worker and the card's layout.
import { describe, expect, it } from "vitest";
import { readPagerOrder } from "../../apps/owner/screens/pager-order";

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
});
