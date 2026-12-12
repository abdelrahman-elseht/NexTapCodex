// Covers one row of the owner's on-phone order history: table, delivery and pickup orders, marks and the guest's details.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OrderRow } from "@/apps/owner/screens/order-history";
import type { KeptOrder } from "@/apps/owner/order-history/store";

const at = new Date(2026, 11, 12, 9, 30).getTime();
const order = (extra: Partial<KeptOrder>): KeptOrder => ({ key: "k", pageId: "p", table: "4", name: "Mona", items: [{ q: 2, n: "Latte", o: ["Oat"] }], note: "", truncated: 0, receivedAt: at, ...extra });

describe("owner order history row", () => {
  it("shows a table order with its time, items and Done mark", () => {
    const html = renderToStaticMarkup(<OrderRow order={order({ state: "done", note: "No sugar" })} locale="en" />);
    expect(html).toContain("Table 4 · Mona");
    expect(html).toContain("2026-12-12 09:30");
    expect(html).toContain("2 × Latte (Oat)");
    expect(html).toContain("Done");
    expect(html).toContain("No sugar");
  });

  it("shows a delivery order's number and address, a Check mark, and Arabic words", () => {
    const html = renderToStaticMarkup(<OrderRow order={order({ table: "", mode: "delivery", phone: "201012345678", details: "12 Nile St", flagged: true, state: "stamped" })} locale="ar" />);
    expect(html).toContain("توصيل · Mona");
    expect(html).toContain('<span dir="ltr">201012345678</span> · 12 Nile St');
    expect(html).toContain("مختوم");
    expect(html).toContain("تحقق");
  });
});
