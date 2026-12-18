import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OrderLines } from "@/apps/owner/screens/order-lines";
import type { PagerOrder } from "@/apps/owner/screens/pager-order";

const order: PagerOrder = { table: "3", name: "", items: [{ n: "Croissant", q: 1, x: "sold_out" }], note: "", truncated: 0, receivedAt: 1_765_000_000_000 };

describe("order lines on the red ringing screen", () => {
  it("shows the sold-out line in inherited bold text there, and in amber on a white card", () => {
    const onRed = renderToStaticMarkup(<OrderLines order={order} locale="en" large onRed />);
    const card = renderToStaticMarkup(<OrderLines order={order} locale="en" />);
    expect(onRed).toContain("⚠ Sold out, not in the total");
    expect(onRed).not.toContain("text-amber-700");
    expect(onRed).toContain("font-bold");
    expect(card).toContain("text-amber-700");
  });
});
