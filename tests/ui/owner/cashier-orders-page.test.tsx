// The cashier phone's Orders page and foot as first drawn (apps/owner/screens/counter/): one open order with the others as
// rows, what the open order shows without Details, a customer's cancel, the empty tabs, the Undo and failed lines, and no
// Stamps page on a plan without loyalty. No DOM here: the presses are in tests/e2e/journey-j6-cashier.spec.ts.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { BottomBar } from "@/apps/owner/screens/counter/bottom-bar";
import { OrdersPage, type OrdersView } from "@/apps/owner/screens/counter/orders/orders-page";
import type { Holding } from "@/apps/owner/screens/counter/orders/held-answer";
import type { AnswerPayload } from "@/apps/owner/screens/counter/orders/answers";
import { buildTabs, collect, type Known } from "@/apps/owner/screens/counter/orders/tabs";
import { newCame } from "@/apps/owner/screens/counter/orders/words";
import type { Orders } from "@/apps/owner/screens/counter/orders/use-orders";
import type { PagerOrder } from "@/apps/owner/screens/pager-order";
import type { KeptOrder } from "@/apps/owner/order-history/store";

const NOW = Date.now();
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const order = (n: number, more: Partial<PagerOrder> = {}): PagerOrder => ({ id: id(n), table: String(n), name: `Guest ${n}`, items: [{ n: `Item ${n}`, q: n }], note: "", truncated: 0, receivedAt: NOW - (100 - n) * 1000, ...more });
const kept = (value: PagerOrder, more: Partial<KeptOrder> = {}) => ({ ...value, k: value.id!, b: "b", p: "p", ...more }) as unknown as KeptOrder;
const none: Holding<AnswerPayload> = { held: null, sending: [], failed: [] };

function orders(history: KeptOrder[], holding = none): Orders {
  const held: Known["held"] = [...(holding.held ? [{ ...holding.held, hold: "held" as const, order: holding.held.payload.order }] : []),
    ...holding.failed.map((item) => ({ id: item.id, action: item.action, hold: "failed" as const, problem: item.problem, order: item.payload.order }))];
  const entries = collect({ ring: [], handled: [], history, records: [], held, linked: null });
  return { ready: true, entries, tabs: buildTabs(entries, NOW), now: NOW, lateMinutes: 5, holding, session: { records: new Map(), notices: [], staff: null }, moreLater: 0 };
}
const place = (ar = false, loyalty = true) => ({ base: "/owner/businesses/b/pages/p/counter", ar, pageTitle: "Cafe", loyalty, onSignedOut: () => undefined });
const page = (value: Orders, view: OrdersView = { tab: null, open: {} }, ar = false, loyalty = true) => renderToStaticMarkup(createElement(MemoryRouter, null,
  createElement(OrdersPage, { orders: value, place: place(ar, loyalty), view, setView: () => undefined, show: null, onShown: () => undefined, again: 0 })));
const count = (html: string, part: string) => html.split(part).length - 1;
const payload = (value: PagerOrder): AnswerPayload => ({ base: "/b", order: value, group: 0, phone: "" });

describe("the cashier's Orders page", () => {
  it("opens one order, the oldest, with the others as rows and a count on each tab", () => {
    const html = page(orders([kept(order(2)), kept(order(1)), kept(order(3)), kept(order(4), { state: "done", doneAt: NOW })]));
    expect(count(html, 'data-testid="open-order"')).toBe(1);
    expect(count(html, 'data-testid="order-row"')).toBe(2);
    expect(html.indexOf("Table 1 · Guest 1")).toBeLessThan(html.indexOf("Table 2 · Guest 2"));
    for (const tab of ['New <span class="tabular-nums">3</span>', 'Making <span class="tabular-nums">1</span>', 'Ready <span class="tabular-nums">0</span>']) expect(html).toContain(tab);
    expect(count(html, 'data-testid="confirm-order"')).toBe(1);
    expect(count(html, 'data-testid="ignore-order"')).toBe(1);
    expect(count(html, "For a fake order. Not counted in sales.")).toBe(1);
  });

  it("shows what needs a person before Confirm without Details, and keeps the money and number under it", () => {
    const value = order(1, { repeat: true, flagged: true, stamp: true, phone: "01012345678", prices: { subtotal: 19000, service: 0, tax: 0, delivery: 0, total: 19000, currency: "EGP" }, items: [{ n: "Latte", q: 2, p: 19000 }] });
    const html = page(orders([kept(value)]));
    for (const part of ["Possible repeat", "Check before you make it", "Also adds 1 stamp to", "010•••678", "Confirm order", "Details", "Total"]) expect(html).toContain(part);
    expect(html).toMatch(/EGP[^]*190\.00[^]*Confirm order<\/button>/);
    expect(html).not.toContain("01012345678");
    const typed = page(orders([kept(order(2, { stampByPhone: true, groupStamps: 2 }))]));
    expect(typed).toContain('id="stamp-guest-phone"');
    expect(typed).toContain("Group order: 2 other customers added a number.");
    // the count is everyone; with no number for the customer who ordered, the order cannot stamp anyone yet
    expect(typed).toContain("2 more cards");
    expect(typed).toContain("type that number too");
    const group = page(orders([kept(order(3, { stamp: true, phone: "01012345678", groupStamps: 2 }))]));
    for (const part of ["Confirm stamps their cards too. Lower the number if someone isn&#x27;t at the table.", "2 more cards", "</span> and 2 friends"]) expect(group).toContain(part);
    const arabic = page(orders([kept(order(3, { stamp: true, phone: "01012345678", groupStamps: 2 }))]), undefined, true);
    for (const part of ["التأكيد يختم بطاقاتهم أيضًا.", "بطاقتان إضافيتان", "وإلى صاحبين"]) expect(arabic).toContain(part);
    // tier 3: no stamp anywhere on the order
    const off = page(orders([kept(order(2, { stampByPhone: true, groupStamps: 2 }))]), undefined, false, false);
    expect(off).not.toContain("stamp-guest-phone");
    expect(off).not.toContain("Group order");
  });

  it("shows a delivery's options, address, note and number without Details, and its address on a closed row", () => {
    const delivery = order(1, { mode: "delivery", name: "", phone: "01000000001", details: "12 Example Street", building: "Floor 3", instructions: "Call first", note: "No sugar", items: [{ n: "Latte", q: 2, o: ["Milk: Oat"] }] });
    const html = page(orders([kept(delivery)]));
    for (const part of ["Oat", "12 Example Street", "Floor 3", "Call first", "No sugar", "01000000001", "WhatsApp", 'href="tel:']) expect(html).toContain(part);
    const row = page(orders([kept(order(1)), kept({ ...delivery, id: id(2) })]));
    expect(row.slice(row.indexOf('data-testid="order-row"'))).toContain("12 Example Street");
    expect(row).not.toContain("01000000001");
  });

  it("says a customer cancelled, with Close and nothing to confirm", () => {
    const html = page(orders([kept(order(1), { state: "cancelled", byGuest: true })]));
    expect(html).toContain("The customer cancelled this order.");
    expect(html).toContain('data-testid="close-order"');
    expect(html).not.toContain('data-testid="confirm-order"');
    expect(page(orders([kept(order(1)), kept(order(2), { state: "cancelled", byGuest: true })]))).toContain("The customer cancelled this order.");
  });

  it("opens Making when nothing is new, with Ready for the order due first, and says what an empty tab is for", () => {
    const making = page(orders([kept(order(1), { state: "done", doneAt: NOW })]));
    expect(making).toContain("Ready, tell the customer");
    expect(making).toContain("Cancel order");
    expect(page(orders([]))).toContain("New orders appear here.");
    // without alerts an order can go to another phone only, so New promises nothing (the line above says why)
    const quiet = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(OrdersPage, { orders: orders([]), place: place(), view: { tab: null, open: {} }, setView: () => undefined,
      show: null, onShown: () => undefined, again: 0, noAlerts: true })));
    expect(quiet).toContain("Turn on alerts so new orders show here.");
    expect(quiet).not.toContain("New orders appear here.");
    expect(page(orders([]), { tab: "ready", open: {} })).toContain("Ready orders appear here until they are picked up.");
    expect(page(orders([kept(order(1), { state: "done", doneAt: NOW, readyAt: NOW })]), { tab: "ready", open: {} })).toContain("Picked up");
  });

  it("puts what the customer has under its own heading, leaves it out of the count, and offers Remove now and Not picked up", () => {
    const made = { state: "done" as const, doneAt: NOW, readyAt: NOW };
    const value = [kept(order(1), { ...made, gotAt: NOW }), kept(order(2), made)];
    const html = page(orders(value), { tab: "ready", open: {} });
    expect(html).toContain('Ready <span class="tabular-nums">1</span>');
    expect(html.indexOf("Table 2 · Guest 2")).toBeLessThan(html.indexOf("Picked up by customer</h2>"));
    expect(html.indexOf("Picked up by customer</h2>")).toBeLessThan(html.indexOf("Table 1 · Guest 1"));
    expect(html).toContain("Leaves by itself in 5 min");
    // the order still waiting is the one open, with its own button
    expect([count(html, 'data-testid="picked-up"'), count(html, 'data-testid="not-picked-up"')]).toEqual([1, 0]);
    const open = page(orders(value), { tab: "ready", open: { ready: id(1) } });
    for (const part of ['data-testid="remove-now"', "Remove now", 'data-testid="not-picked-up"', "Not picked up"]) expect(open).toContain(part);
    expect(open).not.toContain('data-testid="picked-up"');
    // only picked-up orders: the tab still shows them, with a count of nothing to do
    const only = page(orders([value[0]!]), { tab: "ready", open: {} });
    expect(only).toContain('Ready <span class="tabular-nums">0</span>');
    expect(only).toContain('data-testid="remove-now"');
    expect(only).not.toContain("Ready orders appear here");
    const arabic = page(orders(value), { tab: "ready", open: { ready: id(1) } }, true);
    for (const part of ["استلمها العميل</h2>", "استلمه العميل", "يختفي تلقائيًا بعد 5 دقائق", "إزالة الآن", "لم يستلمه"]) expect(arabic).toContain(part);
  });

  it("keeps a held Confirm in Making and returns a failed one to New with why and Try again", () => {
    const value = order(1);
    const held = orders([kept(value)], { ...none, held: { id: value.id!, action: "done", payload: payload(value) } });
    expect(page(held, { tab: "making", open: {} })).toContain("The confirm is not sent yet.");
    const failed = orders([kept(value)], { ...none, failed: [{ id: value.id!, action: "done", payload: payload(value), problem: "unsure" }] });
    const html = page(failed);
    expect(html).toContain("Connection lost. Checking this order.");
    expect(html).toContain('data-testid="try-again"');
  });

  it("is in formal Arabic, with «العميل»", () => {
    const html = page(orders([kept(order(1), { state: "done", doneAt: NOW })]), undefined, true);
    expect(html).toContain("جاهز، أخبر العميل");
    expect(html).toContain("قيد التحضير");
    expect(html).not.toContain("الضيف");
  });
});

describe("the new-order line", () => {
  it("counts in both languages", () => {
    expect([1, 3].map((n) => newCame(n, false))).toEqual(["1 new order came", "3 new orders came"]);
    expect([1, 2, 3, 11].map((n) => newCame(n, true))).toEqual(["وصل طلب جديد", "وصل طلبان جديدان", "وصلت 3 طلبات جديدة", "وصل 11 طلبًا جديدًا"]);
  });
});

describe("the cashier screen's foot", () => {
  const bar = (value: Orders, stamps = true) => renderToStaticMarkup(createElement(BottomBar, { ar: false, page: "orders", onPage: () => undefined, stamps, orders: value, onScreen: undefined, onShow: () => undefined }));

  it("has no Stamps page on a plan without loyalty", () => {
    expect(bar(orders([]))).toContain('data-testid="nav-stamps"');
    const tier3 = bar(orders([]), false);
    expect(tier3).not.toContain('data-testid="nav-stamps"');
    expect(tier3).toContain('data-testid="nav-orders"');
    expect(tier3).toContain('data-testid="nav-more"');
  });

  it("offers Undo for a held answer and Try again for one that failed", () => {
    const value = order(1);
    expect(bar(orders([kept(value)], { ...none, held: { id: value.id!, action: "done", payload: payload(value) } }))).toContain("Table 1 confirmed");
    const failed = bar(orders([kept(value)], { ...none, failed: [{ id: value.id!, action: "done", payload: payload(value), problem: "signed_out" }] }));
    expect(failed).toContain("Your sign-in ended, so the order is not answered yet.");
    expect(failed).toContain('data-testid="try-again-all"');
  });
});
