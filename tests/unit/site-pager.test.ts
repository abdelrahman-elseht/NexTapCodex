import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";

// The order pager on the guest's page (pager-show.js and paper.js) and what the other files do for it. No test here lays out, draws
// or sounds anything: that is the browser checklist's.
const site = new URL("../../workers/phase1-foundation/public/profile-assets/site/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, site), "utf8");
const cart = read("cart.js");
const slice = (source: string, from: string, to: string) => {
  const start = source.indexOf(from), end = source.indexOf(to, start);
  expect([start >= 0, end > start], from).toEqual([true, true]);
  return source.slice(start, end);
};

describe("the bill kept with a sent order", () => {
  /** cart.js's own receipt and keep-order lines on a made-up order, on a phone that takes `room` characters at most. */
  const sent = ({ room = Infinity, mode = "dine_in" } = {}) => {
    const store = new Map<string, string>(), tried: number[] = [], shown: Array<Record<string, unknown>> = [];
    const element = () => ({ hidden: false, textContent: "" });
    const context: Record<string, unknown> = {
      JSON, Object, Intl, Date, String, Number, Boolean, Promise, setTimeout: () => 0,
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => { tried.push(v.length); if (v.length > room) throw new Error("full"); store.set(k, v); },
      },
      document: { querySelector: () => null },
      SEGMENTS: [{ id: mode, label: "Dine in" }], mode: 0, language: "en",
      ITEMS: [{ name: "Latte", qty: 2, price: 45, showOptions: true, options: ["Oat milk"] }],
      details: { name: "Mona Guest", note: "allergic to nuts", instructions: "ring twice", address: "12 Nile Street", building: "Flat 3", pickup: "", tableNumber: "7" },
      summaryEl: { querySelector: element }, PRODUCTS: [], CHARGES: {}, CURRENCY: "EGP",
      SiteCartOrder: { isValidLine: () => true, isHandoffDestination: () => true, detailsText: () => "12 Nile Street, Flat 3", chargeRows: () => ({ tax: { minor: 1260, percent: 14 }, deals: [] }),
        whatsappUrl: () => "https://wa.me/201000000000?text=Mona", orderMessage: () => "" },
      SiteCopy: { t: (text: string) => text }, SITE_RAW: { settings: { whatsapp: "https://wa.me/201000000000" }, messages: {} },
      CF: { shopName: "Cafe", shopArea: "Zamalek", redirectSeconds: 5, stamps: {}, doneLabel: "Done", onsite: {}, whatsapp: { invalid: "Review changed items", noDestination: "No number" } },
      cfWhen: { format: () => "22 Dec 2026, 14:00" }, money: (n: number) => `${n} EGP`, unitPrice: () => 45, lineOf: () => 90,
      orderAmounts: () => ({ totalMinor: 10260 }), r2: (n: number) => n, dealText: () => "", receiptOptions: (o: string[]) => o.join(", "), validItems: () => [],
      SitePagerRequest: { endpoint: () => "/api/pager/cafe" }, SiteWaiterCode: undefined, keepLast: () => undefined, saveCart: () => undefined, paintOrder: () => undefined, sentOrders: () => undefined,
      askReceipt: () => undefined, plainSlip: () => undefined, BOOKING: false, SiteReceipt: (o: Record<string, unknown>) => { shown.push(o); return { close: () => undefined }; },
    };
    context.window = context;
    createContext(context);
    runInContext(`let lastBill, codeBody = null, receipt = null; const SENT_KEY = "nextap:sent:cafe";
${slice(cart, "    const keepSentOrder = ", "    window.SiteCartSent = ")}
${slice(cart, "    const closeConfirmReceipt = ", "    // The network's shared order limit")}
Object.assign(globalThis, { showConfirmReceipt, keepSentOrder, bill: () => lastBill });`, context);
    const run = context as unknown as { showConfirmReceipt: (sent?: boolean, paid?: number) => void; keepSentOrder: (id: string, body: object) => void; bill: () => unknown };
    run.showConfirmReceipt(true, 10260);
    const body = { tableNumber: "7", customerName: "Mona Guest", note: "allergic to nuts", phone: "01000000000", idempotencyKey: "k", items: [{ name: "Latte", quantity: 2 }] };
    run.keepSentOrder("order-1", body);
    return { run, store, tried, shown, kept: () => JSON.parse(store.get("nextap:sent:cafe") ?? "[]") as Array<Record<string, any>>, items: context.ITEMS as unknown[] };
  };

  it("holds the receipt's own lines, and no name, phone, note or address", () => {
    for (const mode of ["dine_in", "delivery"]) {
      const p = sent({ mode }), [order] = p.kept();
      expect(Object.keys(order!)).toEqual(["id", "at", "bill", "body"]);
      expect(order!.bill).toEqual({ shop: "Cafe", area: "Zamalek", when: "22 Dec 2026, 14:00", items: [{ qty: 2, name: "Latte", amt: "90 EGP", sub: "2 × 45 EGP · Oat milk" }],
        sums: [["Subtotal", "90 EGP"], ["Taxes", "12.6 EGP", "(14%)"]], totalLabel: "Total", total: "102.6 EGP" });
      // the receipt on screen keeps the guest's own details; what is stored for the pager does not
      expect(JSON.stringify(p.shown[0])).toContain("Mona Guest");
      expect(JSON.stringify(order!.bill)).not.toMatch(/Mona|allergic|Nile|Flat|ring twice|0100/);
    }
  });

  it("is left out when the phone is full, and the order is still kept", () => {
    const whole = sent().tried[0]!, p = sent({ room: whole - 1 });
    expect(p.tried).toHaveLength(2);
    expect(p.kept().map((o) => [o.id, o.bill, Boolean(o.body)])).toEqual([["order-1", undefined, true]]);
    // nothing at all can be stored: the cart still empties and nothing throws
    const none = sent({ room: 0 });
    expect([none.kept(), none.items]).toEqual([[], []]);
  });

  it("never carries an earlier order's lines", () => {
    const p = sent();
    expect(p.run.bill()).toBeTruthy();
    // the next receipt cannot open: its order is kept with no lines rather than the last one's
    (p.run as unknown as { SiteCartOrder: { isValidLine: () => boolean } }).SiteCartOrder.isValidLine = () => false;
    p.items.push({ name: "Tea", qty: 1 });
    p.run.showConfirmReceipt(true);
    expect(p.run.bill()).toBeUndefined();
  });
});
