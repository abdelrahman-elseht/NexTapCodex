// The cashier's scanned-order card (Job 8 items 3 to 5): the server's prices, flags and total are drawn before Send, a code
// over 40 lines is refused with its count, and names up to 80 letters are read whole. The card itself has no DOM suite, so
// the priced view is rendered through the staff order lines it uses, and its wiring is read from the source.
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { pricedScan, readOrderCode, type ScannedOrder } from "@/apps/owner/screens/counter/order-code-scan";
import { OrderLines } from "@/apps/owner/screens/order-lines";

const source = readFileSync("apps/owner/screens/counter/order-code-scan.tsx", "utf8");
const ID = "6f1c2b3a-1d2e-4f5a-8b9c-0d1e2f3a4b5c";
const nxo1 = (lines: unknown[]) => `NXO1:j${Buffer.from(JSON.stringify({ i: ID, t: "4", l: lines, a: Math.round(Date.now() / 6e4) })).toString("base64url")}`;
const scanned: ScannedOrder = { orderId: ID, tableNumber: "4", items: [{ name: "Flat white", quantity: 2 }, { name: "Croissant", quantity: 1 }, { name: "Pizza", quantity: 1 }] };
const prices = {
  lines: [{ name: "Flat white", quantity: 2, lineMinor: 7600 }, { name: "Croissant", quantity: 1, problem: "sold_out" as const }, { name: "Pizza", quantity: 1, problem: "gone" as const }],
  totals: { subtotalMinor: 7600, serviceMinor: 0, taxMinor: 0, deliveryFeeMinor: 0, totalMinor: 7600, currency: "EGP" },
};

describe("scanned order card: the server's prices before Send", () => {
  it("draws each line's price, the sold-out and not-on-the-menu flags and the server's total", () => {
    const view = pricedScan(scanned, prices)!;
    const html = renderToStaticMarkup(<OrderLines order={view} locale="en" />);
    expect(html).toMatch(/2×<\/span> Flat white<\/span><span[^>]*>EGP\s76\.00/);
    expect(html).toContain("Sold out, not in the total");
    expect(html).toContain("No longer on the menu, not in the total");
    expect(html).toMatch(/Total<\/dt><dd[^>]*>EGP\s76\.00/);
    const arabic = renderToStaticMarkup(<OrderLines order={view} locale="ar" />);
    expect(arabic).toContain("نفد، ليس في الإجمالي");
  });

  it("says when the guest's loyalty gift could not be used, as the guest's phone showed a lower total", () => {
    expect(pricedScan(scanned, { ...prices, giftMissed: "used" })!.gift).toBe("missed");
    expect(pricedScan(scanned, prices)!.gift).toBeUndefined();
    expect(source).toContain("{view && <OrderWarnings order={view} ar={ar} />}");
  });

  it("falls back to names only when the server sends no prices (a page with no published menu)", () => {
    expect(pricedScan(scanned, {})).toBeNull();
  });

  it("sends a flagged order only as 'Send anyway', with confirmFlagged and the total the card showed", () => {
    expect(source).toContain("{ ...scanned, preview: true }");
    expect(source).toContain('flagged ? tr("Send anyway", "أرسل رغم ذلك")');
    expect(source).toContain("...(flagged ? { confirmFlagged: true } : {})");
    expect(source).toContain("expectTotalMinor: view.prices.total");
    expect(source).toContain('{view ? <OrderLines order={view}');
  });
});

describe("scanned order code: line count and name length", () => {
  it("refuses a code over 40 lines with its count instead of cutting it (Job 8 item 4)", async () => {
    expect(await readOrderCode(nxo1(Array.from({ length: 45 }, () => ["Tea", 1, []])))).toEqual({ tooMany: 45 });
    const forty = await readOrderCode(nxo1(Array.from({ length: 40 }, () => ["Tea", 1, []])));
    expect(forty && typeof forty === "object" && "items" in forty ? forty.items : []).toHaveLength(40);
    expect(source).toContain("This code has ${count} items; only ${MAX_CODE_LINES} can be sent. Ask the customer to send a second order.");
    expect(source).toContain("في هذا الكود ${count} صنفًا، ويمكن إرسال ${MAX_CODE_LINES} فقط. اطلب من العميل أن يرسل طلبًا ثانيًا.");
  });

  it("reads a name up to 80 letters whole, by letters, and options up to 60 (Job 8 item 5)", async () => {
    const long = "Iced Vanilla Oat Cloud Latte with Extra Caramel Drizzle and Toasted Coconut Foam";
    const emoji = `${"a".repeat(79)}😀b`;   // a two-unit letter at the cut stays whole
    const read = await readOrderCode(nxo1([[`${long}!`, 1, ["x".repeat(70)]], [emoji, 1, []]]));
    const items = read && typeof read === "object" && "items" in read ? read.items : [];
    expect(items[0]).toEqual({ name: long, quantity: 1, options: ["x".repeat(60)] });
    expect(items[1]!.name).toBe(`${"a".repeat(79)}😀`);
  });
});
