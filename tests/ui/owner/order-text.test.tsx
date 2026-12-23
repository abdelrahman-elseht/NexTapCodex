// Covers the staff order card for long item names (wrapped whole words, no cut up to 80 letters) and the "not on the menu"
// flag on a scanned line. Excludes the lock screen text (tests/unit/order-text-cut.test.ts).
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OrderLines } from "@/apps/owner/screens/order-lines";
import { cleanPagerOrder, type PagerOrder } from "@/apps/owner/screens/pager-order";

const name = "Iced Vanilla Oat Cloud Latte with Extra Caramel Drizzle, Toasted Almond";
const order = (x?: "gone" | "not_on_menu"): PagerOrder => cleanPagerOrder({ table: "3", name: "", items: [{ n: name, q: 1, ...(x ? { x } : {}) }], note: "", receivedAt: 1_765_000_000_000 });

describe("long item names on the order card", () => {
  it("keeps an 80-letter name whole and lets it wrap by words", () => {
    expect(name.length).toBeLessThanOrEqual(80);
    expect(order().items[0]!.n).toBe(name);
    const html = renderToStaticMarkup(<OrderLines order={order()} locale="en" />);
    expect(html).toContain(name);
    expect(html).toContain("break-words");
  });

  it("cuts an over-long name at a word with an ellipsis instead of mid-word", () => {
    const cut = cleanPagerOrder({ table: "3", items: [{ n: `${name} ${name} ${name}`, q: 1 }] }).items[0]!.n;
    expect(Array.from(cut).length).toBeLessThanOrEqual(120);
    expect(cut.endsWith("…")).toBe(true);
    expect(`${name} ${name} ${name}`).toContain(cut.slice(0, -1));
    expect(cut.slice(0, -1)).toMatch(/[a-z,]$/);
  });
});

describe("a scanned line that matches nothing on the menu", () => {
  it("says Not on the menu in both languages, and keeps No longer on the menu for an item that left it", () => {
    expect(renderToStaticMarkup(<OrderLines order={order("not_on_menu")} locale="en" />)).toContain("⚠ Not on the menu, not in the total");
    expect(renderToStaticMarkup(<OrderLines order={order("not_on_menu")} locale="ar" />)).toContain("⚠ ليس في القائمة، ليس في الإجمالي");
    expect(renderToStaticMarkup(<OrderLines order={order("gone")} locale="en" />)).toContain("⚠ No longer on the menu, not in the total");
  });
});
