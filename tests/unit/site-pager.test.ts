import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";

// The order pager on the guest's page (pager-show.js and paper.js) and what the other files do for it. No test here lays out, draws
// or sounds anything: that is the browser checklist's.
const site = new URL("../../workers/phase1-foundation/public/profile-assets/site/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, site), "utf8");
const cart = read("cart.js"), show = read("pager-show.js"), paper = read("paper.js"), receipt = read("receipt.js");
const slice = (source: string, from: string, to: string) => {
  const start = source.indexOf(from), end = source.indexOf(to, start);
  expect([start >= 0, end > start], from).toEqual([true, true]);
  return source.slice(start, end);
};

describe("the bill kept with a sent order", () => {
  /** cart.js's own receipt and keep-order lines on a made-up order, on a phone that takes `room` characters at most. */
  const sent = ({ room = Infinity, mode = "dine_in", paid = 10260 as number | null, page = {} as Record<string, unknown> } = {}) => {
    const store = new Map<string, string>(), tried: number[] = [], shown: Array<Record<string, unknown>> = [];
    const element = () => ({ hidden: false, textContent: "" });
    const context: Record<string, unknown> = {
      JSON, Object, Intl, Date, String, Number, Boolean, Promise, setTimeout: () => 0,
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => { tried.push(v.length); if (v.length > room) throw new Error("full"); store.set(k, v); },
      },
      document: { querySelector: () => null, getElementById: () => null },
      SEGMENTS: [{ id: mode, label: "Dine in" }], mode: 0, language: "en",
      ITEMS: [{ name: "Latte", qty: 2, price: 45, showOptions: true, options: ["Oat milk"] }],
      details: { name: "Mona Guest", note: "allergic to nuts", instructions: "ring twice", address: "12 Nile Street", building: "Flat 3", pickup: "", tableNumber: "7" },
      summaryEl: { querySelector: element }, PRODUCTS: [], CHARGES: {}, CURRENCY: "EGP",
      SiteCartOrder: { isValidLine: () => true, isHandoffDestination: () => true, detailsText: () => "12 Nile Street, Flat 3", chargeRows: () => ({ tax: { minor: 1260, percent: 14 }, deals: [] }),
        whatsappUrl: () => "https://wa.me/201000000000?text=Mona", orderMessage: () => "" },
      SiteCopy: { t: (text: string) => text }, SITE_RAW: { settings: { whatsapp: "https://wa.me/201000000000", business: { name: "Cafe", area: "Zamalek" } }, messages: {} },
      cfWhen: { format: () => "22 Dec 2026, 14:00" }, money: (n: number) => `${n} EGP`, unitPrice: () => 45, lineOf: () => 90,
      orderAmounts: () => ({ totalMinor: 10260 }), r2: (n: number) => n, dealText: () => "", receiptOptions: (o: string[]) => o.join(", "), validItems: () => [],
      SitePagerRequest: { endpoint: () => "/api/pager/cafe" }, SiteWaiterCode: undefined, keepLast: () => undefined, saveCart: () => undefined, paintOrder: () => undefined, sentOrders: () => undefined,
      askReceipt: () => undefined, plainSlip: () => undefined, BOOKING: false, LATER: true, T: { when: "When" }, timeText: () => "As soon as possible", SiteReceipt: (o: Record<string, unknown>) => { shown.push(o); return { close: () => undefined }; },
    };
    Object.assign(context, page);
    context.window = context;
    createContext(context);
    runInContext(`let lastBill, codeBody = null, receipt = null; const SENT_KEY = "nextap:sent:cafe";
${slice(cart, "    const dealText = ", "    const saveCart = ")}
${slice(cart, "    const keepSentOrder = ", "    window.SiteCartSent = ")}
${slice(cart, "    // the delivery address as the details card shows it", "    // The network's shared order limit")}
Object.assign(globalThis, { showConfirmReceipt, keepSentOrder, bill: () => lastBill });`, context);
    const run = context as unknown as { showConfirmReceipt: (sent?: boolean, paid?: number | null) => void; keepSentOrder: (id: string, body: object) => void; bill: () => unknown };
    run.showConfirmReceipt(true, paid);
    const body = { tableNumber: "7", customerName: "Mona Guest", note: "allergic to nuts", phone: "01000000000", idempotencyKey: "k", items: [{ name: "Latte", quantity: 2 }] };
    run.keepSentOrder("order-1", body);
    return { run, store, tried, shown, kept: () => JSON.parse(store.get("nextap:sent:cafe") ?? "[]") as Array<{ id: string; bill?: unknown; body?: unknown }>, items: context.ITEMS as unknown[] };
  };

  it("offers the waiter's code only where a waiter must scan it, and says why the order was not sent", () => {
    const { run, shown } = sent({ mode: "dine_in" });
    const open = run.showConfirmReceipt as (sent: unknown, paid?: number | null, unrung?: boolean, failed?: unknown) => void;
    runInContext("codeBody = {}", run as never);
    shown.length = 0;
    open("order-1", null); open("order-1", null, true); open(undefined, null, false, ["No internet. Order not sent", "Show the code"]);
    expect(shown.map(o => Boolean(o.onCode))).toEqual([false, true, true]);
    expect(shown.map(o => o.note)).toEqual(["Request sent. Staff will be with you soon.", "Order sent. Please tell your waiter too.", "No internet. Order not sent"]);
    expect(shown.map(o => Boolean(o.unsent))).toEqual([false, false, true]);
    expect(shown[2]!.aside).toBe("Show the code");
  });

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

  describe("the sums are listed in the order they are worked out, so they add up from the top (owner, Dec 23)", () => {
    const page = createContext({ URL });
    for (const file of ["../profile-cart-routing.js", "cart-order.js"]) runInContext(read(file), page);
    type Computed = { totalMinor: number };
    const order = (page as unknown as { SiteCartOrder: {
      amounts(lines: unknown[], charges: unknown, mode: string): Computed;
      chargeRows(charges: unknown, mode: string, computed: Computed): unknown;
      orderMessage(input: unknown): string;
    } }).SiteCartOrder;
    const bun = { productId: "bun", name: "Bun", qty: 3, price: 4.75, priceMinor: 475, options: [] as string[] };
    const tea = { productId: "tea", name: "Tea", qty: 1, price: 7.6, priceMinor: 760, options: [] as string[] };
    const two = { id: "b2g1", kind: "buy_get", on: true, buy: 2, get: 1, productIds: ["bun"] };
    const cases = [
      { mode: "dine_in", charges: { onsite: { taxPercent: 14, servicePercent: 12 }, deals: [two] },
        sums: [["Subtotal", "21.85 EGP"], ["Buy 2 get 1 free", "-4.75 EGP"], ["Service fees", "2.05 EGP"], ["Taxes", "2.68 EGP", "(14%)"]], total: "21.83 EGP",
        text: ["Buy 2 get 1 free: -4.75 EGP", "Service (12%): 2.05 EGP", "Taxes (14%): 2.68 EGP", "Total: 21.83 EGP"] },
      { mode: "delivery", charges: { delivery: { taxPercent: 14, deliveryFeeMinor: 2500 }, deals: [{ id: "fd", kind: "free_delivery", on: true }, two] },
        sums: [["Subtotal", "21.85 EGP"], ["Buy 2 get 1 free", "-4.75 EGP"], ["Taxes", "2.39 EGP", "(14%)"], ["Delivery Fees", "25.00 EGP"], ["Free delivery", "-25.00 EGP"]], total: "19.49 EGP",
        text: ["Buy 2 get 1 free: -4.75 EGP", "Taxes (14%): 2.39 EGP", "Delivery Fees: 25.00 EGP", "Free delivery: -25.00 EGP", "Total: 19.49 EGP"] },
      { mode: "pickup", charges: { pickup: { taxPercent: 14 }, deals: [{ id: "ten", kind: "order_off", on: true, pct: 10 }, two] },
        sums: [["Subtotal", "21.85 EGP"], ["Buy 2 get 1 free", "-4.75 EGP"], ["Discount 10%", "-1.71 EGP"], ["Taxes", "2.15 EGP", "(14%)"]], total: "17.54 EGP",
        text: ["Buy 2 get 1 free: -4.75 EGP", "Discount 10%: -1.71 EGP", "Taxes (14%): 2.15 EGP", "Total: 17.54 EGP"] },
    ];

    it("on the receipt", () => {
      for (const { mode, charges, sums, total } of cases) {
        const computed = order.amounts([bun, tea], charges, mode);
        const p = sent({ mode, paid: null, page: { SiteCartOrder: { ...order, isValidLine: () => true }, ITEMS: [bun, tea], CHARGES: charges, orderAmounts: () => computed,
          lineOf: (it: typeof bun) => it.price * it.qty, money: (n: number) => `${n.toFixed(2)} EGP`, r2: (n: number) => Math.round(n * 100) / 100 } });
        expect([p.shown[0]!.sums, p.shown[0]!.total], mode).toEqual([sums, total]);
      }
    });

    it("in the WhatsApp message", () => {
      for (const { mode, charges, text } of cases) {
        const computed = order.amounts([bun, tea], charges, mode), rows = order.chargeRows(charges, mode, computed);
        const message = order.orderMessage({ language: "en", modeId: mode, details: "x", orderNo: "NS-1", items: [], rows, totalMinor: computed.totalMinor, currency: "EGP" });
        expect(message.split("\n").slice(-text.length), mode).toEqual(text);
      }
    });
  });
});

describe("the pager's files", () => {
  /** A file run on a page that has only what `page` gives it. */
  const run = (source: string, page: Record<string, unknown>) => { const context: Record<string, unknown> = { Math, JSON, Object, ...page }; context.window = context; createContext(context); runInContext(source, context); return context; };

  it("comes after order-ready.js to a phone with a sent order: once the page is loaded and idle, or 2.6 s on while a receipt is open", () => {
    for (const [open, readyState] of [[false, "complete"], [false, "interactive"], [true, "complete"], [true, "interactive"]] as const) {
      const added: Array<{ src: string; async: boolean }> = [], waits: number[] = [], idle: Array<() => void> = [], loads: Array<() => void> = [];
      let later: (() => void) | undefined;
      const context = run(`${slice(cart, "    const late = {}", "    const SENT_KEY")}; sentOrders();`, {
        addEventListener: (type: string, work: () => void) => { if (type === "load") loads.push(work); },
        document: { readyState, getElementById: () => null, querySelector: (query: string) => open && query === ".cf-overlay" ? {} : null, createElement: () => ({}), body: { appendChild: (script: (typeof added)[number]) => { added.push(script); return script; } } },
        SiteSentOrder: () => undefined, requestIdleCallback: (work: () => void) => idle.push(work), setTimeout: (work: () => void, ms: number) => { later = work; waits.push(ms); },
      });
      const names = () => added.map((script) => script.src.replace("/profile-assets/site/", "").replace(".js", ""));
      expect(names()).toEqual(["order-card", "order-ready"]);
      // a page that still loads is left alone: a returning guest's intro does not wait for the pager
      const loading = !open && readyState !== "complete";
      expect([waits, idle.length, loads.length], `${open} ${readyState}`).toEqual(open ? [[2600], 0, 0] : [[], loading ? 0 : 1, loading ? 1 : 0]);
      if (loading) loads[0]!();
      (open ? later! : idle[0]!)();
      expect(names()).toEqual(["order-card", "order-ready", "receipt", "paper-sound", "crumple", "paper", "pager-show"]);
      // they run in the order they were asked for: pager-show.js finds the receipt and the paper there
      expect(added.every((script) => script.async === false)).toBe(true);
      expect(context.SitePagerShow).toBeUndefined();
    }
  });

  it("leaves the plain cards, with no error, when paper.js or receipt.js never arrived", () => {
    for (const page of [{}, { PagerLook: () => ({}) }, { SiteReceipt: {} }]) expect(run(show, page).SitePagerShow).toBeUndefined();
  });

  it("takes only the stamp film's box for that film, never a price's own shadow", () => {
    let at: { tagName: string; shadowRoot?: object } | null = null;
    const film = () => (run(`${slice(show, "  const film = ", ", hidden = ")}; globalThis.found = film();`, { innerWidth: 360, innerHeight: 640, doc: { elementFromPoint: () => at } }) as { found: unknown }).found;
    for (const [element, covered] of [[null, false], [{ tagName: "DIV" }, false], [{ tagName: "FLOW-NUMBER", shadowRoot: {} }, false], [{ tagName: "DIV", shadowRoot: {} }, true]] as const) {
      at = element;
      expect(Boolean(film()), element?.tagName ?? "nothing").toBe(covered);
    }
  });

  it("looks again every 400 ms while something covers the paper, however that thing leaves", () => {
    let covered = true, plays = 0, now = 0;
    const timers: Array<[() => void, number]> = [];
    const context = run(`${slice(show, "  const whenSeen = ", "\n\n  /** Runs film() once")}; globalThis.whenSeen = whenSeen;`, { hidden: () => covered, performance: { now: () => now }, setTimeout: (work: () => void, ms: number) => { timers.push([work, ms]); } });
    const card = { isConnected: true };
    (context.whenSeen as (e: object, film: () => void) => void)(card, () => { plays += 1; });
    timers.shift()![0]();   // still covered: it looks again
    expect([plays, timers.map(([, ms]) => ms)]).toEqual([0, [400]]);
    covered = false;        // gone by a swipe, Escape or by itself: no tap is needed
    timers.shift()![0]();
    expect([plays, timers.length]).toEqual([1, 0]);
    // an order that is over while it waits asks nothing more
    covered = true;
    (context.whenSeen as (e: object, film: () => void) => void)(card, () => undefined);
    card.isConnected = false; covered = false;
    timers.shift()![0]();
    expect(timers).toHaveLength(0);
    // nothing covers it, but another film has the stage: it waits that film out
    card.isConnected = true; context.SiteStage = now + 1000;
    (context.whenSeen as (e: object, film: () => void) => void)(card, () => { plays += 1; });
    timers.shift()![0]();
    expect([plays, timers.length]).toEqual([1, 1]);
    now += 1000; timers.shift()![0]();
    expect([plays, timers.length]).toEqual([2, 0]);
  });

  it("takes the stage for its print and its bin, and hears of another film without stopping its own sound for it", () => {
    expect(show).toContain("window.SiteStage = p.free; };");
    // "I got it": another order's print, or a stamp's film, waits for the bin (4.2 s: the slowest ending, the broom); Undo for the ball coming back
    expect(show).toContain("if (!still.matches) window.SiteStage = max(window.SiteStage || 0, performance.now() + 4200);");
    expect(show).toContain("if (!still.matches) window.SiteStage = performance.now() + 1200;");
    expect(slice(show, "  const film = ", "  /** Runs film() as soon")).not.toContain("SiteStage");
  });

  it("adds its styles to the body, after site.css, so they win as on the approved page", () => {
    expect(show).toContain("el('style', '', doc.body, CSS + look.css)");
    expect(read("order-card.js")).toContain("document.head.append(Object.assign(document.createElement('style')");
    expect(read("crumple.js")).toContain("document.body.appendChild(Object.assign(document.createElement('style')");
  });

  it("leaves the line and the buttons under the paper in the page's flow, so they never cover it", () => {
    expect(show).toContain(".pg-card>.rp-say{position:relative;");
    expect(show).toContain(".pg-card>.so-actions{position:relative;");
    expect(show).not.toContain("sticky");
    expect(show).not.toContain(".so-actions::before");
    expect(read("order-card.js")).not.toContain("sticky");
  });

  it("fetches the loyalty film ahead for an order that will get a stamp, and only then", () => {
    const map = Object.fromEntries(["stamps", "stamp-card", "stamp-sound", "last-stamp"].map((n) => [`/profile-assets/site/${n}.js`, `/h/${n}.js`]));
    const fetched = ({ phone = "010", loyalty = true, still = false, stamps = 1 }) => {
      const links: string[] = [];
      run(`${slice(show, "  const filmAhead = ", "  const scan = ")}; filmAhead({ body: { phone: ${JSON.stringify(phone)} } });`, {
        data: { loyalty, publicPageSlug: "cafe" }, still: { matches: still }, localStorage: { getItem: () => JSON.stringify({ card: { stamps, stampsNeeded: 5 } }) },
        doc: { getElementById: () => ({ textContent: JSON.stringify(map) }), createElement: () => ({}), head: { querySelector: () => null, append: (link: { href: string }) => links.push(link.href) } },
      });
      return links;
    };
    expect(fetched({})).toEqual(["/h/stamps.js", "/h/stamp-card.js", "/h/stamp-sound.js"]);
    expect(fetched({ stamps: 4 })).toEqual(["/h/stamps.js", "/h/stamp-card.js", "/h/stamp-sound.js", "/h/last-stamp.js"]);
    for (const none of [{ phone: "" }, { loyalty: false }, { still: true }]) expect(fetched(none)).toEqual([]);
  });

  it("puts the receipt's own lines on the paper, and an order kept without them its items and how many", () => {
    let bill: Record<string, unknown> = {};
    const element = (): Record<string, unknown> => ({ children: [{}, {}], classList: { add: () => undefined, toggle: () => undefined }, style: {}, removeAttribute: () => undefined, querySelector: () => element() });
    const context = run(paper, { matchMedia: () => ({ matches: false }), SiteReceipt: { kit: { dress: () => undefined, bill: (o: Record<string, unknown>) => { bill = o; return ""; } } } });
    const look = (context.PagerLook as (kit: object) => { make: () => { fill: (o: object) => void } })({
      el: element, logo: () => undefined, photo: () => Promise.resolve(false), photos: () => [], photoOf: () => undefined, label: () => "Table 4", circle: () => ["", "", 0],
      arc: () => ({}), T: { items: "Items" }, name: "Cafe", doc: { querySelector: () => null },
    });
    const body = { tableNumber: "4", items: [{ name: "Latte", quantity: 2 }, { name: "Tea", quantity: 1 }] };
    const kept = { shop: "Cafe", area: "Zamalek", when: "22 Dec", items: [{ qty: 2, name: "Latte", amt: "90 EGP", sub: "" }], sums: [["Subtotal", "90 EGP"]], totalLabel: "Total", total: "90 EGP" };
    look.make().fill({ body, bill: kept });
    expect(bill).toMatchObject({ ...kept, big: "Table 4" });
    expect(bill.guest).toBeUndefined();
    look.make().fill({ body });
    expect(bill).toMatchObject({ items: [{ qty: 2, name: "Latte", amt: "" }, { qty: 1, name: "Tea", amt: "" }], sums: [], totalLabel: "Items", total: 3 });
  });

  it("writes the money again, once, on a paper drawn before a gift on the order was lost", () => {
    const written: string[] = [], drawn: unknown[] = [];
    const element = (): Record<string, unknown> => ({ children: [{}, {}], classList: { add: () => undefined, toggle: () => undefined }, style: {}, removeAttribute: () => undefined,
      querySelector: (name: string) => ({ ...element(), replaceWith: () => written.push(name) }) });
    const context = run(paper, { matchMedia: () => ({ matches: false }), SiteReceipt: { kit: { dress: () => undefined, bill: (o: { total: unknown }) => { drawn.push(o.total); return ""; } } } });
    const look = (context.PagerLook as (kit: object) => { make: () => { fill: (o: object) => void } })({
      el: element, logo: () => undefined, photo: () => Promise.resolve(false), photos: () => [], photoOf: () => undefined, label: () => "", circle: () => ["", "", 0],
      arc: () => ({}), T: {}, name: "Cafe", doc: { querySelector: () => null },
    });
    const made = look.make(), lost = { body: {}, owed: 20000, bill: { total: "200.00" } };
    made.fill({ body: {}, bill: { total: "150.00" } });
    made.fill({ body: {}, bill: { total: "150.00" } });
    expect([drawn, written]).toEqual([["150.00"], []]);
    made.fill(lost);
    made.fill(lost);
    expect([drawn, written]).toEqual([["150.00", "200.00"], [".cf-sums", ".cf-total"]]);
  });

  it("plays the stamp's sound once: the hand itself is silent, and whoever brings it down says so", () => {
    const heard: string[] = [], done: Array<() => void> = [];
    // the stamper itself is drawn on a canvas, which this page has not: a stand-in takes its place
    expect(receipt).toContain("tool = seal, ");
    const context = run(receipt.replace("tool = seal, ", "tool = { style: {} }, "), { self: {}, document: { querySelector: () => null }, setTimeout: () => 0, matchMedia: () => ({ matches: false }), SitePaperSound: (name: string) => heard.push(name), SiteEscape: { html: String } });
    const kit = (context.SiteReceipt as { kit: { press: (host: object, q: () => object, play: () => object, hit: number, landed: () => void) => void } }).kit;
    const element = { offsetLeft: 0, offsetTop: 0, offsetWidth: 0, scrollHeight: 0, scrollTop: 0, style: {}, append: () => undefined, insertAdjacentHTML: () => undefined };
    let landed = 0;
    kit.press(element, () => element, () => ({ finished: { then: (ok: () => void) => done.push(ok) } }), 780, () => { landed += 1; });
    done.forEach((ok) => ok());
    expect([landed, heard]).toEqual([1, []]);
    // receipt.js's two presses (the film, and a new word on an open receipt) and paper.js's one each play it themselves, once
    expect(receipt.match(/landed\(\); window\.SitePaperSound\?\.\('stamp'\);/g)).toHaveLength(2);
    expect(receipt.match(/SitePaperSound\?\.\('stamp'\)/g)).toHaveLength(2);
    expect(paper.match(/SitePaperSound\?\.\('stamp'\)/g)).toHaveLength(1);
    expect(paper).toContain("K.press(sky, s => ");
  });
});

describe("the bin's films", () => {
  it("run in order of time on every way it moves: a browser refuses the whole animation otherwise, and Undo would leave the ball on the page", () => {
    const crumple = read("crumple.js"), frames: number[][] = [];
    const element = (): Record<string, unknown> => ({ style: {}, children: [], className: "", append: () => undefined, before: () => undefined, after: () => undefined, remove: () => undefined, cloneNode: element,
      animate: (list: Array<{ offset: number }>) => { frames.push(list.map((frame) => frame.offset)); return { cancel: () => undefined }; } });
    const context = createContext({ Math, Object, Array });
    runInContext(`const CHASE = 900, PI = Math.PI, min = Math.min, px = String, free = () => {}, getComputedStyle = () => ({ transform: "none" }), element = ${element.toString()};
const document = { createElement: element }, paint = () => [1, 2, 3, 4, 5], copy = () => element();
${slice(crumple, "  const film = (e, list) => ", "\n")}
${slice(crumple, "  const bin = (over, ", "  let straw;")}
globalThis.open = () => bin({}, element(), 0, 0, 1);`, Object.assign(context, { frames }));
    const bin = () => (context.open as () => Record<string, (at?: number) => void>)();
    for (const [name, move] of [["take", (b: Record<string, (at?: number) => void>) => b.take!(0)], ["miss", (b: Record<string, (at?: number) => void>) => b.miss!(0)],
      ["give", (b: Record<string, (at?: number) => void>) => b.give!()], ["off", (b: Record<string, (at?: number) => void>) => { b.take!(0); b.off!(); }]] as const) {
      frames.length = 0;
      move(bin());
      expect(frames.length, name).toBeGreaterThan(0);
      for (const offsets of frames) expect(offsets, name).toEqual([...offsets].sort((a, b) => a - b));
    }
  });
});

describe("a cancel before the print", () => {
  it("leaves the print that was waiting for it: the card's paper is gone, and reading it threw", () => {
    const film = read("pager-show.js").split("\n").find((line) => line.trim().startsWith("r.film = () => {"));
    const window = {} as { SiteStage?: number }, r = { hot: 1, got: false, ring: null, film: (): void => undefined };
    runInContext(film!, createContext({ r, window, o: { made: 0 } }));
    expect(() => r.film()).not.toThrow();
    expect([r.hot, window.SiteStage]).toEqual([1, undefined]);
  });
});
