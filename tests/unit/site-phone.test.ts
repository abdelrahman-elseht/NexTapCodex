// Owns the customer page's phone.js: the WhatsApp number field on delivery and pickup checkout, its required rule, the
// request of a booking type (salon, clinic) sent to staff phones as its guest leaves for WhatsApp (a delivery or pickup order is sent by cart.js), and the stamp count kept on the phone. Also checks that the
// cart goes on without it (a slow or failed download). Excludes the loader's retry (site-lazy-loader) and the Worker routes
// (phase1-loyalty-orders).
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";

import { siteCopy } from "../../workers/phase1-foundation/src/profile-ui/site/site-copy";

const site = "../../workers/phase1-foundation/public/profile-assets/site/";
const read = (name: string) => readFileSync(new URL(`${site}${name}`, import.meta.url), "utf8");
const phoneSource = read("phone.js");
const pagerSource = read("pager-request.js");
const escapeLine = /globalThis\.SiteEscape = .*;/.exec(read("catalog-data.js"))?.[0] ?? "";

type Rule = { key: string; input: string; ok: (value: string) => boolean };
type Listener = (event: { target: unknown; defaultPrevented?: boolean }) => void;

function harness(options: { mode?: "delivery" | "pickup" | "dine_in"; rules?: boolean; booking?: boolean; at?: string; store?: Record<string, string>; lang?: string;
  loyalty?: { line: { en: string; ar: string } | null };
  answers?: Array<{ status: number; body?: unknown }>; now?: number } = {}) {
  const mode = options.mode ?? "delivery";
  const store = new Map(Object.entries(options.store ?? {}));
  const observers: Array<{ callback: (changes: unknown[]) => void; target: unknown; init?: unknown }> = [];
  const requests: Array<{ url: string; body: Record<string, unknown>; keepalive?: boolean | undefined }> = [];
  const answers = [...(options.answers ?? [])];
  const inputs = new Map<string, { id: string; value: string }>();
  const detailListeners: Record<string, Listener[]> = {};
  let phoneHTML = "";
  let stampsLine: { textContent: string; hidden: boolean } | null = null;
  let folds = 0;
  // the bill's details (cart.js detailsHTML): the field goes into the last group of lines to write on
  const card = { offsetHeight: 100 };   // grows by the field's own 45 px when it goes in
  const ask = {
    insertAdjacentHTML: (_where: string, html: string) => {
      card.offsetHeight += 45;
      phoneHTML = html;
      inputs.set("cart-phone", { id: "cart-phone", value: /value="([^"]*)"/.exec(html)?.[1] ?? "" });
      stampsLine = { textContent: />([^<]*)<\/p>\s*<\/div>\s*<\/div>\s*$/.exec(html)?.[1] ?? "", hidden: /data-stamps hidden/.test(html) };
    },
  };
  const slot = { style: { height: "" }, firstElementChild: card, querySelectorAll: () => [{}, ask], querySelector: (selector: string) => (selector === "#cart-phone" && inputs.has("cart-phone") ? {} : null) };
  const rules = { dine_in: [] as Rule[], delivery: [{ key: "address", input: "cart-address", ok: () => true }] as Rule[], pickup: [] as Rule[] };
  const detailsEl = {
    rules: options.rules === false ? undefined : rules,
    at: options.at,
    fold: () => { folds += 1; },
    addEventListener: (type: string, fn: Listener) => { (detailListeners[type] ??= []).push(fn); },
    dispatchEvent: (event: { type: string }) => { (detailListeners[event.type] ?? []).forEach((fn) => fn({ target: detailsEl })); return true; },
    querySelector: (selector: string) => {
      if (selector === ".cart-slot") return slot;
      if (selector === "#table-number") return mode === "dine_in" ? {} : null;
      if (selector === "[data-when]") return { textContent: "Sat 12 Dec, 7:30 PM" };
      if (selector === "[data-stamps]") return stampsLine;
      return null;
    },
  };
  const app = {};
  // the cart's summary card and its line under Confirm (cart.js paintOrder shows it when a price changed)
  let line = { hidden: true, textContent: "" };
  const summary = { querySelector: (selector: string) => (selector === ".cart-status" ? line : null) };
  const sayChanged = (rebuilt = false) => {
    if (rebuilt) line = { hidden: true, textContent: "" };   // a repaint of the lines makes the summary's rows anew
    line.hidden = false;
    observers.filter((o) => o.target === summary).forEach((o) => o.callback([]));
  };
  let cartChecks = 0;   // the cart's own input handler, registered before phone.js runs
  (detailListeners.input ??= []).push(() => { cartChecks += 1; });
  if (mode === "delivery") {
    inputs.set("cart-address", { id: "cart-address", value: "12 Nile St" }); inputs.set("cart-building", { id: "cart-building", value: "Apt 4" });
    inputs.set("cart-instructions", { id: "cart-instructions", value: " Gate code 55 " }); inputs.set("cart-note-text", { id: "cart-note-text", value: "No onions,\nplease" });
  }
  if (mode === "pickup") { inputs.set("cart-name", { id: "cart-name", value: "Mona" }); inputs.set("cart-note-text", { id: "cart-note-text", value: "No onions,\nplease" }); }
  const context: Record<string, unknown> = {
    document: {
      documentElement: { lang: options.lang ?? "en" },
      getElementById: (id: string) => (id === "cart-details" ? detailsEl : id === "cart-summary" ? summary : inputs.get(id) ?? null),
      querySelector: (selector: string) => (selector === ".app" ? app : null),
    },
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) },
    MutationObserver: class { constructor(public callback: (changes: unknown[]) => void) {} observe(target: unknown, init?: unknown) { observers.push({ callback: this.callback, target, init }); } },
    Event: class { constructor(public type: string) {} },
    fetch: (url: string, init: { body: string; keepalive?: boolean | undefined }) => {
      requests.push({ url, body: JSON.parse(init.body) as Record<string, unknown>, keepalive: init.keepalive });
      const answer = answers.shift() ?? { status: 202, body: {} };
      return Promise.resolve({ status: answer.status, ok: answer.status < 300, json: async () => answer.body });
    },
    Date: { now: () => options.now ?? 1_000_000_000_000 },
    crypto: { randomUUID: () => "key-1" },
    SiteCopy: { t: (key: string) => siteCopy(options.lang ?? "en")(key) },
    __nextapSiteData: { publicPageSlug: "cafe", catalog: { pageId: "p1" }, settings: options.booking ? { booking: 1 } : {}, ...(options.loyalty ? { loyalty: options.loyalty } : {}) },
    SiteCartOrder: { fromStored: (saved: { lines?: unknown[] } | null) => (saved?.lines ?? null) },
    encodeURIComponent, JSON, Promise, String, Array, Object, Blob,
  };
  context.globalThis = context;
  createContext(context);
  runInContext(escapeLine, context);
  runInContext(pagerSource, context);
  runInContext(phoneSource, context);
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
  // a receipt the cart adds to .app: its Open WhatsApp link and countdown
  const receipt = () => {
    const linkListeners: Listener[] = [];
    const countObservers = () => observers.filter((o) => o.target === count);
    const count = { value: "5", getAttribute: () => count.value };
    let closes = 0;
    // Cancel is the receipt's first button: it takes the receipt away
    const cancel = { click: () => { closes += 1; host.isConnected = false; } };
    const host = { isConnected: true, querySelector: (s: string): unknown => (s === "a.cf-done" ? { addEventListener: (_t: string, fn: Listener) => linkListeners.push(fn) } : s === "[data-cf-count]" ? count : s === "button" ? cancel : null) };
    observers.filter((o) => o.target === app).forEach((o) => o.callback([{ addedNodes: [host] }]));
    return {
      host,
      closes: () => closes,
      tap: (defaultPrevented = false) => linkListeners.forEach((fn) => fn({ target: null, defaultPrevented })),
      tick: (value: string) => { count.value = value; countObservers().forEach((o) => o.callback([])); },
    };
  };
  return { context, slot, folds: () => folds, sayChanged, summary, line: () => line, store, rules, cartChecks: () => cartChecks, detailsEl, inputs, requests, observers, flush, receipt, html: () => phoneHTML, stamps: () => stampsLine,
    helpers: context.SitePhone as { valid: (v: string) => boolean; countText: (c: unknown) => string; showCount: () => void;
      fieldHTML: (value: string, count: string, optional?: boolean) => string; orderBody: (o: Record<string, unknown>) => Record<string, unknown>;
      clean: (v: string) => string; noteLines: (program: { line: { en: string; ar: string } | null } | null) => string[];
      remember: (number: string, reply: unknown) => void } };
}

/** A salon's or clinic's cart: its requests go to WhatsApp, and to staff phones as the guest leaves. */
const salon = (options: Parameters<typeof harness>[0] = {}) => harness({ mode: "pickup", booking: true, ...options });

describe("phone.js helpers", () => {
  const { helpers } = harness({ rules: false });

  it("takes a WhatsApp number with Arabic digits, spaces or a plus, and refuses one too short", () => {
    expect(helpers.valid("01012345678")).toBe(true);
    expect(helpers.valid("+20 101 234 5678")).toBe(true);
    expect(helpers.valid("٠١٠١٢٣٤٥٦٧٨")).toBe(true);
    expect(helpers.valid("12345")).toBe(false);
    expect(helpers.valid("call me")).toBe(false);
  });

  it("words the count, the ready reward, and nothing for a card with no stamp yet", () => {
    expect(helpers.countText({ state: "card", stamps: 3, stampsNeeded: 8, rewardsReady: 0 })).toBe("You have 3 of 8 stamps. Staff add this order's stamp");
    expect(helpers.countText({ state: "card", stamps: 0, stampsNeeded: 8, rewardsReady: 1, rewardEn: "free latte", rewardAr: "لاتيه" })).toBe("You have 0 of 8 stamps · Your free latte is ready. Staff add this order's stamp");
    expect(helpers.countText({ state: "pending" })).toBe("");
    expect(helpers.countText(null)).toBe("");
    const arabic = harness({ rules: false, lang: "ar" }).helpers;
    expect(arabic.countText({ state: "card", stamps: 3, stampsNeeded: 8, rewardsReady: 1, rewardAr: "مشروب مجاني" })).toBe("معك 3 من 8 أختام · هديتك جاهزة: مشروب مجاني. ختم هذا الطلب يضيفه الكاشير");
  });

  it("escapes what the guest typed in the field", () => {
    const html = helpers.fieldHTML('0101"><img src=x>', "");
    expect(html).toContain('value="0101&quot;&gt;&lt;img src=x&gt;"');
    expect(html).toContain('type="tel"');
    expect(html).toContain("data-stamps hidden");
  });

  it("builds the staff order: no table, the number in plain digits, one line of details, and the name", () => {
    const lines = [{ productId: "latte", name: "Latte", qty: 2, options: [{ name: "Milk", value: "Oat" }] }];
    const delivery = helpers.orderBody({ mode: "delivery", phone: "٠١٠١٢٣٤٥٦٧٨", name: "Ali", detail: "12 Nile St,\n  Maadi", building: "Building 1,\n floor 3", lines });
    // the street and area, and the building / floor / apartment, go apart so staff read each under its own label
    expect(delivery).toMatchObject({ mode: "delivery", phone: "01012345678", details: "12 Nile St, Maadi", building: "Building 1, floor 3", customerName: "Ali", items: [{ id: "latte", name: "Latte", quantity: 2, options: ["Milk: Oat"] }] });
    expect(delivery.tableNumber).toBeUndefined();
    const pickup = helpers.orderBody({ mode: "pickup", phone: "01012345678", name: "Mona", detail: "7:30 PM", building: "Apt 4", lines });
    expect(pickup).toMatchObject({ customerName: "Mona", details: "7:30 PM" });
    expect(pickup.building).toBeUndefined();
  });

  it("keeps delivery instructions and the special instructions out of the address, each in its own field and within its limit", () => {
    const lines = [{ name: "Tea", qty: 1, options: [] }];
    const delivery = helpers.orderBody({ mode: "delivery", phone: "01012345678", name: "", detail: "12 Nile St", instructions: "Gate code 55", note: `No sugar ${"x".repeat(200)}`, lines });
    expect(delivery).toMatchObject({ details: "12 Nile St", instructions: "Gate code 55" });
    expect(String(delivery.note)).toHaveLength(100);
    // pickup has no delivery instructions; an empty note goes as "" (the server ignores it)
    const pickup = helpers.orderBody({ mode: "pickup", phone: "01012345678", name: "Mona", detail: "7:30 PM", instructions: "Gate code 55", note: " ", lines });
    expect(pickup).not.toHaveProperty("instructions");
    expect(pickup).toMatchObject({ note: "" });
  });
});

describe("phone.js notes under the number", () => {
  const line = { en: "Collect 8 stamps, get a free coffee", ar: "اجمع 8 أختام واحصل على قهوة مجانية" };

  it("shows the owner's line with loyalty on, in English and Arabic", () => {
    const { helpers } = harness({ rules: false, loyalty: { line } });
    expect(helpers.noteLines({ line })).toEqual(["Collect 8 stamps, get a free coffee"]);
    expect(helpers.fieldHTML("", "")).toContain("Collect 8 stamps, get a free coffee");
    const arabic = harness({ rules: false, lang: "ar", loyalty: { line } }).helpers;
    expect(arabic.noteLines({ line })).toEqual([line.ar]);
  });

  it("shows no note when the owner turned the line off or loyalty is off, and says nothing about the number", () => {
    for (const lang of ["en", "ar"]) {
      const { helpers } = harness({ rules: false, lang });
      expect(helpers.noteLines({ line: null })).toEqual([]);
      expect(helpers.noteLines(null)).toEqual([]);
      const html = helpers.fieldHTML("", "");
      expect(html).not.toContain("only");
      expect(html).not.toContain("فقط");
    }
  });

  it("escapes an owner's line", () => {
    const { helpers } = harness({ rules: false, loyalty: { line: { en: "<b>Win</b> & more", ar: "x" } } });
    const html = helpers.fieldHTML("", "");
    expect(html).toContain("&lt;b&gt;Win&lt;/b&gt; &amp; more");
    expect(html).not.toContain("<b>Win");
  });
});

describe("phone.js on-site (optional number, loyalty on)", () => {
  const loyalty = { line: { en: "Collect 8 stamps, get a free coffee", ar: "x" } };

  it("adds an optional number field under the table card, with the line, and no rule", () => {
    const h = harness({ mode: "dine_in", loyalty });
    expect(h.html()).toContain('id="cart-phone"');
    expect(h.html()).toContain("(optional)");
    expect(h.html()).toContain("Collect 8 stamps, get a free coffee");
    // required only on delivery and pickup: on-site stays empty-able
    expect(h.rules.dine_in).toEqual([]);
    expect(h.rules.delivery.map((r) => r.key)).toEqual(["address", "phone"]);
  });

  it("marks the label optional in Arabic", () => {
    const h = harness({ mode: "dine_in", lang: "ar", loyalty });
    expect(h.html()).toContain("(اختياري)");
  });

  it("keeps the number and the private card token an on-site order's answer brings", () => {
    const h = harness({ mode: "dine_in", loyalty });
    h.helpers.remember(" 010 1234 5678 ", { cardToken: "K".repeat(43) });
    expect(JSON.parse(h.store.get("nextap:guest")!)).toMatchObject({ phone: "010 1234 5678" });
    expect(h.store.get("nextap:card:cafe")).toBe("K".repeat(43));
    h.helpers.remember("01099999999", {});
    expect(h.store.get("nextap:card:cafe")).toBe("K".repeat(43));
  });

  it("keeps the count and the gift when the order's answer brings the same card another token, not another card's", () => {
    const key = "C".repeat(42), pin = `${key}d${"P".repeat(21)}`, order = `${key}d${"O".repeat(21)}`, kept = { at: 1, t: pin.slice(-8), card: { rewardsReady: 1 }, d: 0, code: "gift" };
    const after = (cardToken: string) => {
      const h = harness({ mode: "dine_in", loyalty });
      h.store.set("nextap:card:cafe", pin);
      h.store.set("nextap:stamps:cafe", JSON.stringify(kept));
      h.helpers.remember("01012345678", { cardToken });
      return JSON.parse(h.store.get("nextap:stamps:cafe")!) as { t: string; code?: string };
    };
    expect(after(order)).toMatchObject({ t: order.slice(-8), code: "gift", card: kept.card });
    expect(after("X".repeat(64)).code).toBeUndefined();
  });

  it("cleans a typed number to plain digits like the delivery order does", () => {
    const { helpers } = harness({ mode: "dine_in", loyalty });
    expect(helpers.clean("٠١٠ 1234-5678")).toBe("01012345678");
    expect(helpers.clean("+20 (101) 234 5678")).toBe("+201012345678");
  });
});

describe("phone.js on checkout", () => {
  it("adds the number field and its rule once, with last time's number filled in, and makes Confirm check again", async () => {
    const h = harness({ store: { "nextap:guest": JSON.stringify({ phone: "01012345678" }) } });
    // the cart's own input handler ran once more as the field went in, so Confirm dims until the number is there
    expect(h.cartChecks()).toBe(1);
    expect(h.html()).toContain('value="01012345678"');
    expect(h.rules.delivery.map((r) => r.key)).toEqual(["address", "phone"]);
    expect(h.rules.pickup.map((r) => r.key)).toEqual(["phone"]);
    expect(h.rules.dine_in).toEqual([]);
    // the rule reads the field itself, so the filled-in number counts without a keystroke
    expect(h.rules.delivery[1]!.ok("")).toBe(true);
    h.inputs.get("cart-phone")!.value = "12";
    expect(h.rules.delivery[1]!.ok("")).toBe(false);
    // running the file again (a second tap) adds nothing
    runInContext(phoneSource, h.context);
    expect(h.rules.delivery.filter((r) => r.key === "phone")).toHaveLength(1);
  });

  it("puts the field back each time the cart redraws the card, and grows a height that is animating", () => {
    const h = harness();
    h.slot.style.height = "300px";
    h.inputs.delete("cart-phone");
    h.observers.find((o) => o.target === h.slot)!.callback([]);
    expect(h.inputs.has("cart-phone")).toBe(true);
    // the target grows by the field's own height (never scrollHeight: a shrinking card would keep its current height)
    expect(h.slot.style.height).toBe("345px");
    // each time the cart may fold the details it now knows into plain rows
    expect(h.folds()).toBe(2);
  });

  it("does nothing on dine-in without loyalty, and nothing without the cart's rules", () => {
    const dine = harness({ mode: "dine_in" });
    expect(dine.html()).toBe("");
    expect(dine.rules.dine_in).toEqual([]);
    const lone = harness({ rules: false });
    expect(lone.html()).toBe("");
    expect(lone.requests).toEqual([]);
  });

  it("sends a booking request to staff phones once, a second before the countdown opens WhatsApp, and keeps the card token", async () => {
    const h = salon({ store: { "nextap:cart:p1": JSON.stringify({ lines: [{ name: "Latte", qty: 1, options: [] }] }) },
      answers: [{ status: 202, body: { cardToken: "T".repeat(43) } }] });
    h.inputs.get("cart-phone")!.value = "010 1234 5678";
    const r = h.receipt();
    r.tick("3");
    r.tick("2");
    expect(h.requests).toEqual([]);
    r.tick("1");
    r.tap();
    await h.flush();
    expect(h.requests).toHaveLength(1);
    expect(h.requests[0]).toMatchObject({ url: "/api/pager/cafe?t=1&l=en", keepalive: true,
      body: { mode: "pickup", customerName: "Mona", phone: "01012345678", details: "", note: "No onions, please", items: [{ name: "Latte", quantity: 1 }] } });
    expect(h.store.get("nextap:card:cafe")).toBe("T".repeat(43));
    expect(JSON.parse(h.store.get("nextap:guest")!)).toMatchObject({ phone: "010 1234 5678" });
  });

  // a browser refuses a keepalive send over 64 KB without sending anything
  it.each([["Arabic", "ق", true], ["Chinese", "茶", false]])("sends the biggest %s order, keeping it alive past the page only when the browser allows", async (_, letter, keepalive) => {
    const lines = Array.from({ length: 40 }, () => ({ name: letter.repeat(80), qty: 1, options: Array.from({ length: 8 }, () => ({ name: "n", value: letter.repeat(57) })) }));
    const h = salon({ store: { "nextap:cart:p1": JSON.stringify({ lines }) } });
    h.inputs.get("cart-phone")!.value = "01012345678";
    h.receipt().tap();
    await h.flush();
    expect(h.requests).toHaveLength(1);
    expect(h.requests[0]!.keepalive).toBe(keepalive);
  });

  it("hands an order the server saved to the cart, which keeps it on the page until staff confirm it", async () => {
    const h = salon({ store: { "nextap:cart:p1": JSON.stringify({ lines: [{ name: "Latte", qty: 1, options: [] }] }) },
      answers: [{ status: 202, body: { orderId: "11111111-1111-4111-8111-111111111111" } }] });
    const kept: [unknown, Record<string, unknown>][] = [];
    h.context.SiteCartSent = (id: unknown, body: Record<string, unknown>) => kept.push([id, body]);
    h.inputs.get("cart-phone")!.value = "01012345678";
    h.receipt().tap();
    await h.context.SiteOrderSending;
    expect(kept).toHaveLength(1);
    expect(kept[0]?.[0]).toBe("11111111-1111-4111-8111-111111111111");
    expect(kept[0]?.[1]).toMatchObject({ mode: "pickup", phone: "01012345678", items: [{ name: "Latte", quantity: 1 }] });

    const refused = salon({ answers: [{ status: 503, body: { error: "staff_unavailable" } }] });
    const none: unknown[] = [];
    refused.context.SiteCartSent = (id: unknown) => { if (id) none.push(id); };   // no id: cart.js keeps nothing
    refused.inputs.get("cart-phone")!.value = "01012345678";
    refused.receipt().tap();
    await refused.context.SiteOrderSending;
    expect(none).toEqual([]);
  });

  // the page's menu check (menu-refresh.js), counted; a changed price then shows the cart's line (sayChanged)
  const checkedGuest = (options: Parameters<typeof harness>[0] = {}) => {
    const h = salon(options);
    const asked: unknown[] = [];
    h.context.SiteMenuCheck = () => asked.push(1);
    h.inputs.set("cart-phone", { id: "cart-phone", value: "01012345678" });
    return { ...h, asked };
  };

  it("checks the menu as a WhatsApp receipt opens, and closes it unsent when a price changed, on a rebuilt summary too", async () => {
    for (const rebuilt of [false, true]) {
      const h = checkedGuest();
      const receipt = h.receipt();
      expect(h.asked).toHaveLength(1);
      expect(h.observers.find((o) => o.target === h.summary)?.init).toEqual({ subtree: true, attributeFilter: ["hidden"] });
      h.sayChanged(rebuilt);
      expect(receipt.closes(), `rebuilt ${rebuilt}`).toBe(1);
      receipt.tick("1");   // closed before the countdown reached 1: nothing is sent
      await h.flush();
      expect(h.requests).toEqual([]);
    }
  });

  it("leaves the receipt alone once the order is on its way (a tap, or the countdown at 1), with or without staff phones", async () => {
    for (const withStaffPhones of [true, false]) {
      for (const leave of ["tap", "count"]) {
        const h = checkedGuest();
        if (!withStaffPhones) h.context.SitePagerRequest = { endpoint: () => null };
        const receipt = h.receipt();
        if (leave === "tap") receipt.tap(); else receipt.tick("1");
        h.sayChanged();
        await h.flush();
        expect(receipt.closes(), `${leave}, staff phones ${withStaffPhones}`).toBe(0);
        expect(h.requests).toHaveLength(withStaffPhones ? 1 : 0);
      }
    }
  });

  it("closes it too after a tap that was stopped, and on a page without staff phones, but not while no price has changed", () => {
    const stopped = checkedGuest();
    const first = stopped.receipt();
    first.tap(true);
    stopped.observers.filter((o) => o.target === stopped.summary).forEach((o) => o.callback([]));   // another row hid or showed
    expect(first.closes()).toBe(0);
    stopped.sayChanged();
    expect(first.closes()).toBe(1);

    const whatsappOnly = checkedGuest();
    whatsappOnly.context.SitePagerRequest = { endpoint: () => null };
    const second = whatsappOnly.receipt();
    whatsappOnly.sayChanged();
    expect(second.closes()).toBe(1);
  });

  it("asks for no menu check at a table", () => {
    const h = checkedGuest({ mode: "dine_in" });
    h.receipt();
    expect(h.asked).toEqual([]);
  });

  it("sends at once on a tap on Open WhatsApp, and never after Cancel or a stopped tap", async () => {
    const tapped = salon({ at: "2027-01-12T19:30" });
    tapped.inputs.get("cart-phone")!.value = "01012345678";
    tapped.receipt().tap();
    await tapped.flush();
    expect(tapped.requests[0]?.body).toMatchObject({ mode: "pickup", customerName: "Mona", details: "Sat 12 Dec, 7:30 PM" });

    const cancelled = salon();
    cancelled.inputs.get("cart-phone")!.value = "01012345678";
    const r = cancelled.receipt();
    r.host.isConnected = false;   // Cancel took the receipt away
    r.tick("1");
    r.tap(true);
    await cancelled.flush();
    expect(cancelled.requests).toEqual([]);
  });

  it("sends nothing for a receipt whose number is missing (the cart would not have let it through)", async () => {
    const h = salon();
    h.inputs.get("cart-phone")!.value = "";
    h.receipt().tap();
    await h.flush();
    expect(h.requests).toEqual([]);
  });

  it("leaves every other delivery and pickup to cart.js: a WhatsApp receipt sends nothing here", async () => {
    for (const mode of ["delivery", "pickup"] as const) {
      const h = harness({ mode });
      h.inputs.get("cart-phone")!.value = "01012345678";
      h.receipt().tap();
      await h.flush();
      expect(h.requests, mode).toEqual([]);
    }
  });

  it("shows the kept count and never asks the server for it (stamps.js reads it and calls showCount)", async () => {
    const token = "C".repeat(43);
    const kept = { at: 1, t: token.slice(-8), card: { state: "card", stamps: 3, stampsNeeded: 8, rewardsReady: 0 } };
    const h = harness({ now: 20 * 864e5, store: { "nextap:card:cafe": token, "nextap:stamps:cafe": JSON.stringify(kept) } });
    await h.flush();
    expect(h.html()).toContain("You have 3 of 8 stamps. Staff add this order&#39;s stamp");
    h.store.set("nextap:stamps:cafe", JSON.stringify({ ...kept, card: { ...kept.card, stamps: 4 } }));
    h.helpers.showCount();
    expect(h.stamps()).toEqual({ textContent: "You have 4 of 8 stamps. Staff add this order's stamp", hidden: false });
    expect(h.requests).toEqual([]);
  });

  // Dec 22: a guest keeps one signed card token for every order (4926261), so a saved order marks the kept count out of date
  it("marks the kept count out of date when an order is saved, and drops another number's count", async () => {
    const token = "T".repeat(43);
    const kept = { at: 1, t: token.slice(-8), card: { state: "card", stamps: 2, stampsNeeded: 8, rewardsReady: 1 }, code: "K".repeat(44), news: { added: 1, won: true } };
    const order = async (cardToken: string) => {
      const h = salon({ store: { "nextap:card:cafe": token, "nextap:stamps:cafe": JSON.stringify(kept), "nextap:cart:p1": JSON.stringify({ lines: [{ name: "Latte", qty: 1, options: [] }] }) },
        answers: [{ status: 202, body: { orderId: "o1", cardToken } }] });
      h.inputs.get("cart-phone")!.value = "010 1234 5678";
      h.receipt().tap();
      await h.flush(); await h.flush();
      return JSON.parse(h.store.get("nextap:stamps:cafe")!) as { at: number };
    };
    const same = await order(token);
    expect(same).toEqual({ ...kept, at: same.at, d: 3 });
    expect(same.at).toBeGreaterThan(1);
    const other = await order("U".repeat(43));
    expect(other).toEqual({ at: other.at, t: "U".repeat(8), d: 3 });
  });
});

// The order route's answers about ordering times (domain/order-closed.ts) on a delivery or pickup receipt. cart.js's `go`
// opens WhatsApp unless SiteOrderSending resolves to true.
describe("phone.js and a type that is closed or stopped", () => {
  const cart = JSON.stringify({ lines: [{ name: "Latte", qty: 1, options: [] }] });
  const closed = { error: "order_limit", closed: 1, reason: "stopped", opensAt: null, message: "Your order did not reach the shop. Delivery is paused for now" };
  const send = async (options: Parameters<typeof harness>[0] = {}) => {
    const h = salon({ store: { "nextap:cart:p1": cart }, ...options });
    const kept: unknown[] = [], checks: unknown[] = [];
    h.context.SiteCartSent = (id: unknown) => { if (id) kept.push(id); };   // no id: cart.js keeps nothing
    h.context.SiteMenuCheck = (soon?: unknown) => checks.push(soon);
    h.inputs.set("cart-phone", { id: "cart-phone", value: "01012345678" });
    const receipt = h.receipt();
    checks.length = 0;   // the menu check as the receipt opens
    receipt.tick("1");
    const refused = await h.context.SiteOrderSending;
    return { ...h, opened: receipt, kept, checks, refused };
  };

  it("adds the page's language, and the pickup time when one was chosen", async () => {
    expect((await send({ lang: "ar" })).requests[0]?.url).toBe("/api/pager/cafe?t=1&l=ar");
    expect((await send({ at: "2027-01-12T19:30" })).requests[0]?.url).toBe("/api/pager/cafe?t=1&l=en&at=2027-01-12T19:30");
    // a booking with no preferred time
    expect((await send({ at: "" })).requests[0]?.url).toBe("/api/pager/cafe?t=1&l=en");
  });

  it("closes the receipt, says why under Confirm, keeps the cart, reads the stops again and keeps WhatsApp shut", async () => {
    for (const lang of ["en", "ar"]) {
      const h = await send({ lang, answers: [{ status: 429, body: closed }] });
      expect(h.refused, lang).toBe(true);
      expect(h.opened.closes()).toBe(1);
      expect(h.line()).toEqual({ hidden: false, textContent: closed.message });
      expect(h.checks).toEqual([undefined]);   // at once, not held to one a minute
      expect(h.kept).toEqual([]);
      expect(h.store.get("nextap:cart:p1")).toBe(cart);
    }
  });

  it("takes an order the book already has as sent", async () => {
    const h = await send({ answers: [{ status: 202, body: { accepted: true, orderId: "o1", already: true } }] });
    expect([h.refused, h.kept, h.opened.closes(), h.line().hidden]).toEqual([undefined, ["o1"], 0, true]);
  });

  it("lets WhatsApp open when there is no answer, and on any other refusal", async () => {
    for (const answers of [[{ status: 503, body: { error: "staff_unavailable" } }], [{ status: 429, body: { error: "rate_limited" } }]]) {
      const h = await send({ answers });
      expect([h.refused, h.opened.closes(), h.line().hidden]).toEqual([undefined, 0, true]);
    }
    const offline = salon({ store: { "nextap:cart:p1": cart } });
    offline.context.fetch = () => Promise.reject(new TypeError("offline"));
    offline.inputs.get("cart-phone")!.value = "01012345678";
    const receipt = offline.receipt();
    receipt.tap();
    expect(await offline.context.SiteOrderSending).toBeUndefined();
    expect([receipt.closes(), offline.line().hidden]).toEqual([0, true]);
  });

  it("forgets an earlier refusal as the next receipt opens", async () => {
    const h = await send({ answers: [{ status: 429, body: closed }] });
    expect(h.context.SiteOrderSending).toBeInstanceOf(Promise);
    h.receipt();
    expect(h.context.SiteOrderSending).toBe(0);
  });
});

describe("the cart without phone.js", () => {
  const cart = read("cart.js");

  it("loads it only from a tap in the cart while delivery or pickup is shown, or on-site with loyalty on, handing over its rules", () => {
    expect(cart).toContain("const loadPhone = () => typeof window.SitePhone === 'function' && (SITE_RAW.loyalty || SEGMENTS[mode].id !== 'dine_in') && SitePhone(detailsEl.rules = REQUIRED);");
    expect(cart).toContain("if (e.target.closest('[data-browse]')) return document.querySelector('.tab[data-index=\"1\"]').click();\n      loadPhone();");
    // never as onclick: its false return would cancel every link on the cart page (WhatsApp, call, directions)
    expect(cart).not.toMatch(/\.onclick\s*=/);
    // and the same load starts when the Cart tab opens (the page loses its inert), not only on the first tap inside
    expect(cart).toContain("phoneWatch.observe(cartHost, { attributes: true, attributeFilter: ['inert'] });");
  });

  it("sends an on-site order's number only when filled in, after checking it, and keeps it for next time", () => {
    expect(cart).toContain("if (phoneText && !SitePhone.valid(phoneText))");
    expect(cart).toContain("...(phoneText && !remote ? { phone: SitePhone.clean(phoneText) } : {})");
    expect(cart).toContain("SitePhone.remember(phoneText, reply)");
  });

  it("keeps a saved delivery or pickup order like a table order, and waits for its answer before opening WhatsApp", () => {
    expect(cart).toContain("window.SiteCartSent = keepSentOrder;");
    expect(cart).toContain("keepSentOrder(saved, body, undefined, unrung);");
    expect(cart).toContain("if (!id) return;");
    // added to the list of waiting orders, so an earlier one stays until staff confirm it; a friend's gift code is not kept
    expect(cart).toContain("[].concat(JSON.parse(localStorage.getItem(SENT_KEY) || '[]')), { id, at: Date.now(), bill, unrung, body: { ...body, idempotencyKey: undefined, friendGifts: undefined } }]");
  });

  it("opens WhatsApp once after that answer or 1.5 s, and never for an order refused as closed or stopped", async () => {
    const go = /^ +go: (\(\) => \{.*\}),$/m.exec(cart)![1]!;
    const run = async (sending: unknown) => {
      const opened: string[] = [];
      const context = createContext({ Promise, keepLast: () => undefined, waUrl: "https://wa.me/1", setTimeout,
        location: { set href(url: string) { opened.push(url); } }, window: { SiteOrderSending: sending } });
      runInContext(`(${go})()`, context);
      await new Promise((resolve) => setTimeout(resolve, 20));
      return opened;
    };
    expect(await run(Promise.resolve(true))).toEqual([]);
    expect(await run(Promise.resolve(undefined))).toEqual(["https://wa.me/1"]);
    expect(await run(undefined)).toEqual(["https://wa.me/1"]);
    const late: Array<() => void> = [];
    const context = createContext({ Promise, keepLast: () => undefined, waUrl: "https://wa.me/1", setTimeout: (done: () => void, ms: number) => { expect(ms).toBe(1500); late.push(done); },
      location: { href: "" }, window: { SiteOrderSending: new Promise(() => undefined) } });
    runInContext(`(${go})()`, context);
    late[0]!();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(runInContext("location.href", context)).toBe("https://wa.me/1");
  });

  it("asks for no number by itself: until phone.js is in, or if it never loads, Confirm needs only the cart's own fields", () => {
    const required = cart.slice(cart.indexOf("const REQUIRED = {"), cart.indexOf("const rulesFor"));
    expect(required).not.toContain("phone");
    // on-site the number is optional and only read when phone.js put its field in (at Confirm, and for the order code
    // drawn ahead, and for the row that shows it once it is known)
    expect(cart.match(/cart-phone/g)).toHaveLength(4);
    expect(cart).toContain("(detailsEl.querySelector('#cart-phone')?.value || '').trim()");
  });
});
