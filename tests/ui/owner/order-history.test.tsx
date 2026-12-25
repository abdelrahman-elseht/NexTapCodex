// Covers Order history's row (closed and opened, English and Arabic), and its numbers: the server's order in the card's
// shape, a range's money and counts, the phone's older orders and whole amounts without ".00". No real customers.
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { OrderRow } from "@/apps/owner/screens/order-history";
import { fromServer, money, onlyOnPhone, rangeStart, totals, type HistoryRow, type ServerDay, type ServerOrder } from "@/apps/owner/order-history/server";
import { buildOrderCsv } from "@/apps/owner/order-history/csv";
import type { KeptOrder } from "@/apps/owner/order-history/store";

const at = new Date(2026, 11, 12, 9, 30).getTime();
const server = (extra: Partial<ServerOrder> = {}): ServerOrder => ({ id: "o1", at, day: "2026-12-12", state: "confirmed", kind: "dine_in",
  sale: { table: "4", items: [{ n: "Latte", q: 2, o: ["Size: Large", "Milk: Oat"], p: 9000 }], prices: { subtotal: 9000, service: 0, tax: 0, delivery: 0, total: 9000, currency: "EGP" } },
  who: { name: "Mona", note: "No sugar" }, ...extra });

const render = (order: HistoryRow, locale: "en" | "ar", open = false) =>
  renderToStaticMarkup(<MemoryRouter><ul><OrderRow order={order} locale={locale} open={open} onToggle={() => undefined} /></ul></MemoryRouter>);

describe("owner order history row", () => {
  it("is one quiet line: where, who, what, how much and when", () => {
    const html = render(fromServer(server(), "p"), "en");
    expect(html).toContain("Table 4 · Mona");
    expect(html).toContain("<bdi>2 Latte</bdi>");
    expect(html).toContain("EGP\u00a090</span>");
    expect(html).toContain("9:30 AM");
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain("No sugar");
  });

  it("says the café's time and puts it in the download, once this phone knows the café's zone", () => {
    vi.stubGlobal("localStorage", { getItem: (key: string) => key === "nextap-cafe-zone:p" ? "Africa/Cairo" : null });
    const order = fromServer(server({ at: Date.parse("2026-12-12T22:30:00Z") }), "p");
    expect(render(order, "en")).toContain("12:30 AM");
    expect(buildOrderCsv([order], "en")).toContain('"2026-12-13 00:30"');
    vi.unstubAllGlobals();
  });

  it("opens in place with options, note and total, and offers the order's page only while it can still be used", () => {
    const html = render(fromServer(server(), "p"), "en", true);
    for (const part of ["Large", "Oat", "No sugar", "Total"]) expect(html).toContain(part);
    expect(html).not.toContain("Open order");
    expect(html).toContain("Orders can be opened for 24 hours only.");
    const fresh = render(fromServer(server({ at: Date.now() - 60_000 }), "p"), "en", true);
    expect(fresh).toContain("Open order");
    expect(fresh).not.toContain("24 hours");
  });

  it("says in grey why an order is not a sale", () => {
    const cancelled = render(fromServer(server({ state: "cancelled", by: "guest" }), "p"), "en");
    expect(cancelled).toContain("Cancelled by guest");
    expect(cancelled).toContain("text-muted-foreground");
    expect(render(fromServer(server({ state: "ignored" }), "p"), "en")).toContain("Ignored");
    expect(render(fromServer(server({ state: "waiting" }), "p"), "en")).toContain("Not confirmed");
  });

  it("shows a delivery order's number, address and a warning in Arabic", () => {
    const html = render(fromServer(server({ kind: "delivery", sale: { table: "", mode: "delivery", items: [{ n: "Latte", q: 1 }], flagged: true },
      who: { name: "Mona", phone: "201012345678", details: "12 Nile St", building: "Apt 4", instructions: "Gate code 55" } }), "p"), "ar", true);
    expect(html).toContain("توصيل · Mona");
    expect(html).toContain('واتساب: <span dir="ltr">201012345678</span>');
    for (const part of ["12 Nile St", "Apt 4", "Gate code 55", "تحقق", "محادثة", "اتصال"]) expect(html).toContain(part);
  });

  it("goes into the download with the same columns a phone's order has", () => {
    const csv = buildOrderCsv([fromServer(server({ state: "cancelled", by: "guest" }), "p"), fromServer(server({ id: "o2", stamped: true }), "p")], "en");
    expect(csv).toContain("2× Latte — Size: Large, Milk: Oat");
    expect(csv).toContain("Cancelled by guest");
    expect(csv).toContain("Stamped");
  });
});

describe("order history numbers", () => {
  const day = (name: string, extra: Partial<ServerDay> = {}): ServerDay => ({ day: name, orders: 5, confirmed: 2, cancelled: 1, ignored: 1, money: { EGP: 1000 }, unpriced: 1, ...extra });

  it("adds up a range's money and counts, with the unanswered ones said", () => {
    const days = [day("2026-12-12"), day("2026-12-06"), day("2026-12-05"), day("2026-10-01", { money: {} })];
    expect(totals(days, rangeStart("today", "2026-12-12"))).toEqual({ orders: 5, cancelled: 1, ignored: 1, waiting: 1, unpriced: 1, money: { EGP: 1000 } });
    expect(totals(days, rangeStart("7", "2026-12-12"))).toMatchObject({ orders: 10, money: { EGP: 2000 } });
    expect(totals(days, rangeStart("30", "2026-12-12"))).toMatchObject({ orders: 15, money: { EGP: 3000 } });
    expect(totals(days, rangeStart("all", "2026-12-12"))).toMatchObject({ orders: 20, money: { EGP: 3000 } });
  });

  it("keeps in view what only this phone has, by order id, and never an order twice", () => {
    const kept = (id: string, receivedAt: number): KeptOrder => ({ key: id, id, pageId: "p", table: "1", name: "", items: [], note: "", truncated: 0, receivedAt });
    const before = new Date(2026, 10, 1, 12).getTime(), recent = new Date(2026, 11, 10, 12).getTime();
    const phone = [kept("o1", at), kept("mine", recent), kept("just-arrived", recent), kept("old", before), kept("moved-zone", before)];
    const listed = [fromServer(server(), "p"), fromServer(server({ id: "moved-zone" }), "p")];
    const known = new Set(["o1", "mine", "old", "moved-zone"]);
    const read = { since: "2026-12-01", more: null, failed: [], known, orders: listed };
    // a day the account lists still shows what it does not hold; what came after the read waits for the next one
    expect(onlyOnPhone(phone, read).map((order) => [order.id, order.day])).toEqual([["mine", "2026-12-10"], ["old", "2026-11-01"]]);
    // a day not loaded yet, or one that could not be read, is not judged
    expect(onlyOnPhone(phone, { ...read, more: "2026-12-11" }).map((order) => order.id)).toEqual(["old"]);
    expect(onlyOnPhone(phone, { ...read, failed: ["2026-12-10"] }).map((order) => order.id)).toEqual(["old"]);
    expect(onlyOnPhone(phone, { ...read, since: null, orders: [] }).map((order) => order.id)).toEqual(["o1", "mine", "just-arrived", "old", "moved-zone"]);
    expect(onlyOnPhone(phone, null)).toHaveLength(5);
    // after the café's midnight an order is today's there, whatever the phone's own zone says
    const night = Date.parse("2026-12-12T22:30:00Z");
    expect(onlyOnPhone([kept("late", night)], { ...read, known: new Set(["late"]), timeZone: "Africa/Cairo" }).map((order) => order.day)).toEqual(["2026-12-13"]);
  });

  it("drops .00 from a whole amount only", () => {
    expect(money(91500, "EGP", "en")).toBe("EGP\u00a0915");
    expect(money(91550, "EGP", "en")).toBe("EGP\u00a0915.50");
    expect(money(91500, "EGP", "ar")).toContain("٩١٥");
  });
});
