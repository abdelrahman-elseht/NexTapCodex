// Owns focused pager payload size and truncation coverage; excludes route and delivery behavior.
import { describe, expect, it } from "vitest";
import { formatPagerPayload } from "../../workers/phase1-foundation/src/domain/pager-push";

describe("pager push payload", () => {
  it.each([1, 5, 40])("formats %i items within the encrypted body allowance", (count) => {
    const payload = formatPagerPayload({ tableNumber: "12", items: Array.from({ length: count }, (_, i) => ({ name: `Item ${i}`, quantity: 1 })) });
    expect(payload.byteLength + 86 + 1 + 16).toBeLessThanOrEqual(4096);
  });
  it("carries the checkout offers the guest's cart applied, and still fits with 40 long items", () => {
    const offers = ["Buy 1 get 1 free -50.00 EGP", "Free delivery -25.00 EGP"];
    const value = JSON.parse(new TextDecoder().decode(formatPagerPayload({ tableNumber: "4", offers, items: [{ name: "Tea", quantity: 2 }] }))) as { of?: string[] };
    expect(value.of).toEqual(offers);
    const full = formatPagerPayload({ tableNumber: "4", offers: Array(5).fill("ع".repeat(80)), items: Array.from({ length: 40 }, (_, i) => ({ name: `طبق ${i} ${"ممتاز ".repeat(8)}`, quantity: 1 })) });
    expect(full.byteLength + 86 + 1 + 16).toBeLessThanOrEqual(4096);
  });
  it("carries the time the server sent the ring, so a late push still shows the order's own time", () => {
    const before = Date.now();
    const value = JSON.parse(new TextDecoder().decode(formatPagerPayload({ tableNumber: "4", items: [{ name: "Tea", quantity: 1 }] }))) as { at?: number };
    expect(value.at).toBeGreaterThanOrEqual(before);
    expect(value.at).toBeLessThanOrEqual(Date.now());
    const test = JSON.parse(new TextDecoder().decode(formatPagerPayload({ kind: "test" }))) as Record<string, unknown>;
    expect(test).not.toHaveProperty("at");
  });
  it("carries the guest's name beside the table", () => {
    const value = JSON.parse(new TextDecoder().decode(formatPagerPayload({ tableNumber: "4", customerName: "أحمد", items: [{ name: "Tea", quantity: 1 }] }))) as { table: string; name?: string };
    expect(value).toMatchObject({ table: "4", name: "أحمد" });
  });
  it("carries the page ids that let a tap open the order in the owner app, still within the allowance", () => {
    const ids = { businessId: "b".repeat(36), pageId: "p".repeat(36) };
    const plain = JSON.parse(new TextDecoder().decode(formatPagerPayload({ tableNumber: "4", items: [] }))) as Record<string, unknown>;
    expect(plain).not.toHaveProperty("b");
    const payload = formatPagerPayload({ ...ids, tableNumber: "12", customerName: "ع".repeat(40), items: Array.from({ length: 40 }, (_, i) => ({ name: `طبق ${i} ${"ممتاز ".repeat(8)}`, quantity: 1 })) });
    expect(JSON.parse(new TextDecoder().decode(payload))).toMatchObject({ b: ids.businessId, p: ids.pageId });
    expect(payload.byteLength + 103).toBeLessThanOrEqual(4096);
  });
  it("keeps a priced order's totals and each shown line's price when long lines are cut, within the allowance", () => {
    const prices = { subtotalMinor: 400000, serviceMinor: 48000, taxMinor: 62720, deliveryFeeMinor: 2500, totalMinor: 513220, currency: "EGP" };
    const items = Array.from({ length: 40 }, (_, i) => ({ name: `طبق ${i} ${"ممتاز ".repeat(8)}`, quantity: 1, options: ["حجم: كبير"], ...(i === 3 ? { problem: "gone" as const } : { minor: 10000 }) }));
    const payload = formatPagerPayload({ tableNumber: "12", customerName: "ع".repeat(40), offers: Array(5).fill("ع".repeat(60)), offerMinors: [1, 2, 3, 4, 5], prices, items });
    const value = JSON.parse(new TextDecoder().decode(payload)) as { items: Array<{ n: string; p?: number; x?: string }>; truncated?: number; om?: number[]; pr?: Record<string, unknown> };
    expect(value.truncated).toBeGreaterThan(0);
    expect(value.pr).toEqual({ s: 400000, sv: 48000, tx: 62720, df: 2500, t: 513220, c: "EGP" });
    expect(value.om).toEqual([1, 2, 3, 4, 5]);
    expect(value.items[0]).toMatchObject({ p: 10000 });
    expect(value.items[3]).toMatchObject({ x: "gone" });
    expect(value.items.at(-1)).toMatchObject({ p: 10000 });
    expect(payload.byteLength + 103).toBeLessThanOrEqual(4096);
  });
  it("marks a line sold at an offer price, and no other", () => {
    const value = JSON.parse(new TextDecoder().decode(formatPagerPayload({ tableNumber: "4", items: [{ name: "Tea", quantity: 1, minor: 2400, offer: true }, { name: "Cake", quantity: 1, minor: 4500 }] }))) as { items: Array<{ d?: number }> };
    expect(value.items.map((item) => item.d)).toEqual([1, undefined]);
  });
  it("carries how the customer's loyalty card stood", () => {
    const value = JSON.parse(new TextDecoder().decode(formatPagerPayload({ tableNumber: "4", card: { stamps: 3, needed: 8, ready: 1, taken: 2 }, items: [] }))) as { lc?: number[] };
    expect(value.lc).toEqual([3, 8, 1, 2]);
  });
  it("names the card's ready gift beside it, and leaves the name out before any line of a long order", () => {
    const card = { stamps: 0, needed: 8, ready: 1, taken: 2 }, gift = { en: "x".repeat(60), ar: "ع".repeat(60) };
    const read = (count: number, named: boolean) => {
      const bytes = formatPagerPayload({ tableNumber: "4", card: named ? { ...card, gift } : card, items: Array.from({ length: count }, () => ({ name: "ممتاز ".repeat(8), quantity: 1 })) });
      expect(bytes.byteLength + 103).toBeLessThanOrEqual(4096);
      return { ...JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>, at: 0 };
    };
    expect(read(1, true)).toEqual({ ...read(1, false), lg: [gift.en, gift.ar] });
    expect(read(1, false)).not.toHaveProperty("lg");
    // the longest order that fits without the name, and one that is cut anyway
    const most = Array.from({ length: 40 }, (_, at) => 40 - at).find((count) => !("truncated" in read(count, false)))!;
    for (const count of [most, 40]) expect(read(count, true)).toEqual(read(count, false));
  });
  it("truncates whole lines and counts omitted items", () => {
    const payload = formatPagerPayload({ tableNumber: "12", customerName: "ع".repeat(40), items: Array.from({ length: 40 }, (_, i) => ({ name: `طبق ${i} ${"ممتاز ".repeat(8)}`, quantity: 1 })) });
    const value = JSON.parse(new TextDecoder().decode(payload)) as { items: Array<{ n: string }>; truncated?: number };
    expect(value.truncated).toBeGreaterThan(0);
    // the count is its own field, for each screen to say in its own language: no name carries it
    expect(value.truncated).toBe(40 - value.items.length);
    expect(value.items.every((item) => !item.n.includes("more items"))).toBe(true);
    expect(payload.byteLength + 103).toBeLessThanOrEqual(4096);
  });

  it("keeps delivery instructions apart from the address, marks orders counter mode should not ring for, and still fits", () => {
    const read = (bytes: Uint8Array) => JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
    const full = { tableNumber: "", customerName: "ع".repeat(40), mode: "delivery" as const, phone: "201012345678", details: "ع".repeat(200), building: "ع".repeat(100), instructions: "ع".repeat(100), note: "ع".repeat(100),
      orderId: "0d4b7c1e-2f3a-4b5c-8d6e-7f8091a2b3c4", businessId: "b".repeat(36), pageId: "p".repeat(36), stamp: true, counterQuiet: true, flagged: true,
      items: Array.from({ length: 40 }, (_, i) => ({ name: `طبق ${i} ${"ممتاز ".repeat(8)}`, quantity: 1, options: ["حجم: كبير"] })) };
    const bytes = formatPagerPayload(full);
    expect(read(bytes)).toMatchObject({ m: "delivery", ad: full.details, bu: full.building, di: full.instructions, note: full.note, q: 1, s: 1 });
    expect(bytes.byteLength + 103).toBeLessThanOrEqual(4096);
    expect(read(formatPagerPayload({ tableNumber: "3", items: [] }))).not.toHaveProperty("q");
    // A table order with no number and loyalty on: `l`, so staff can type the guest's number to stamp it.
    expect(read(formatPagerPayload({ tableNumber: "3", stampByPhone: true, items: [] }))).toMatchObject({ l: 1 });
    expect(read(formatPagerPayload({ tableNumber: "3", items: [] }))).not.toHaveProperty("l");
  });

  it("carries the order id and the spam flag for the staff's Done and Ignore", () => {
    const read = (bytes: Uint8Array) => JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
    const id = "0d4b7c1e-2f3a-4b5c-8d6e-7f8091a2b3c4";
    expect(read(formatPagerPayload({ tableNumber: "3", orderId: id, flagged: true, items: [{ name: "Tea", quantity: 1 }] }))).toMatchObject({ o: id, f: 1 });
    const plain = read(formatPagerPayload({ tableNumber: "3", orderId: id, items: [{ name: "Tea", quantity: 1 }] }));
    expect(plain.o).toBe(id); expect(plain.f).toBeUndefined();
    // Still there when the items had to be dropped to fit.
    const huge = read(formatPagerPayload({ tableNumber: "3", orderId: id, flagged: true, items: Array.from({ length: 40 }, () => ({ name: "x".repeat(80), quantity: 1, options: Array(8).fill("y".repeat(60)) })) }));
    expect(huge).toMatchObject({ o: id, f: 1 });
  });
});
