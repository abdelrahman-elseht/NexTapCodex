// Owns the customer page's phone.js: the WhatsApp number field on delivery and pickup checkout, its required rule, the
// order sent to staff phones as the guest leaves for WhatsApp, and the stamp count kept on the phone. Also checks that the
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

function harness(options: { mode?: "delivery" | "pickup" | "dine_in"; rules?: boolean; store?: Record<string, string>; lang?: string;
  loyalty?: { line: { en: string; ar: string } | null };
  answers?: Array<{ status: number; body?: unknown }>; now?: number } = {}) {
  const mode = options.mode ?? "delivery";
  const store = new Map(Object.entries(options.store ?? {}));
  const observers: Array<{ callback: (changes: unknown[]) => void; target: unknown }> = [];
  const requests: Array<{ url: string; body: Record<string, unknown>; keepalive?: boolean | undefined }> = [];
  const answers = [...(options.answers ?? [])];
  const inputs = new Map<string, { id: string; value: string }>();
  const detailListeners: Record<string, Listener[]> = {};
  let phoneHTML = "";
  let stampsLine: { textContent: string; hidden: boolean } | null = null;
  const card = {
    offsetHeight: 100,   // grows by the field's own 45 px when it goes in
    insertAdjacentHTML: (_where: string, html: string) => {
      card.offsetHeight += 45;
      phoneHTML = html;
      inputs.set("cart-phone", { id: "cart-phone", value: /value="([^"]*)"/.exec(html)?.[1] ?? "" });
      stampsLine = { textContent: />([^<]*)<\/p>\s*<\/div>\s*<\/div>\s*<\/div>\s*$/.exec(html)?.[1] ?? "", hidden: /data-stamps hidden/.test(html) };
    },
  };
  const rules = { dine_in: [] as Rule[], delivery: [{ key: "address", input: "cart-address", ok: () => true }] as Rule[], pickup: [] as Rule[] };
  const detailsEl = {
    rules: options.rules === false ? undefined : rules,
    style: { height: "" },
    scrollHeight: 640,
    addEventListener: (type: string, fn: Listener) => { (detailListeners[type] ??= []).push(fn); },
    dispatchEvent: (event: { type: string }) => { (detailListeners[event.type] ?? []).forEach((fn) => fn({ target: detailsEl })); return true; },
    querySelector: (selector: string) => {
      if (selector === ".cart-card") return card;
      if (selector === "#table-number") return mode === "dine_in" ? {} : null;
      if (selector === "#cart-phone") return inputs.has("cart-phone") ? {} : null;
      if (selector === "#cart-address") return mode === "delivery" ? {} : null;
      if (selector === "#cart-pickup") return mode === "pickup" ? {} : null;
      if (selector === ".pickup-text") return { textContent: "Sat 12 Dec, 7:30 PM" };
      if (selector === "[data-stamps]") return stampsLine;
      return null;
    },
  };
  const app = {};
  let cartChecks = 0;   // the cart's own input handler, registered before phone.js runs
  (detailListeners.input ??= []).push(() => { cartChecks += 1; });
  if (mode === "delivery") {
    inputs.set("cart-address", { id: "cart-address", value: "12 Nile St" }); inputs.set("cart-building", { id: "cart-building", value: "Apt 4" });
    inputs.set("cart-instructions", { id: "cart-instructions", value: " Gate code 55 " }); inputs.set("cart-note-text", { id: "cart-note-text", value: "No onions,\nplease" });
  }
  if (mode === "pickup") inputs.set("cart-name", { id: "cart-name", value: "Mona" });
  const context: Record<string, unknown> = {
    document: {
      documentElement: { lang: options.lang ?? "en" },
      getElementById: (id: string) => (id === "cart-details" ? detailsEl : inputs.get(id) ?? null),
      querySelector: (selector: string) => (selector === ".app" ? app : null),
    },
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) },
    MutationObserver: class { constructor(public callback: (changes: unknown[]) => void) {} observe(target: unknown) { observers.push({ callback: this.callback, target }); } },
    Event: class { constructor(public type: string) {} },
    fetch: (url: string, init: { body: string; keepalive?: boolean | undefined }) => {
      requests.push({ url, body: JSON.parse(init.body) as Record<string, unknown>, keepalive: init.keepalive });
      const answer = answers.shift() ?? { status: 202, body: {} };
      return Promise.resolve({ status: answer.status, ok: answer.status < 300, json: async () => answer.body });
    },
    Date: { now: () => options.now ?? 1_000_000_000_000 },
    crypto: { randomUUID: () => "key-1" },
    SiteCopy: { t: (key: string) => siteCopy(options.lang ?? "en")(key) },
    __nextapSiteData: { publicPageSlug: "cafe", catalog: { pageId: "p1" }, ...(options.loyalty ? { loyalty: options.loyalty } : {}) },
    SiteCartOrder: { fromStored: (saved: { lines?: unknown[] } | null) => (saved?.lines ?? null) },
    encodeURIComponent, JSON, Promise, String, Array, Object,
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
    const host = { isConnected: true, querySelector: (s: string) => (s === "a.cf-done" ? { addEventListener: (_t: string, fn: Listener) => linkListeners.push(fn) } : s === "[data-cf-count]" ? count : null) };
    observers.filter((o) => o.target === app).forEach((o) => o.callback([{ addedNodes: [host] }]));
    return {
      host,
      tap: (defaultPrevented = false) => linkListeners.forEach((fn) => fn({ target: null, defaultPrevented })),
      tick: (value: string) => { count.value = value; countObservers().forEach((o) => o.callback([])); },
    };
  };
  return { context, store, rules, cartChecks: () => cartChecks, detailsEl, inputs, requests, observers, flush, receipt, html: () => phoneHTML, stamps: () => stampsLine,
    helpers: context.SitePhone as { valid: (v: string) => boolean; countText: (c: unknown) => string; stale: (k: unknown, t: string, now: number) => boolean;
      fieldHTML: (value: string, count: string, optional?: boolean) => string; orderBody: (o: Record<string, unknown>) => Record<string, unknown>;
      clean: (v: string) => string; noteLines: (program: { line: { en: string; ar: string } | null } | null) => string[];
      remember: (number: string, reply: unknown) => void } };
}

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

  it("reads the server again only when the kept count is a day old or the card token changed", () => {
    const token = "A".repeat(35) + "lasteigh";
    const now = 10 * 864e5;
    expect(helpers.stale(null, token, now)).toBe(true);
    expect(helpers.stale({ at: now - 1000, t: "lasteigh" }, token, now)).toBe(false);
    expect(helpers.stale({ at: now - 864e5, t: "lasteigh" }, token, now)).toBe(true);
    expect(helpers.stale({ at: now - 1000, t: "oldtoken" }, token, now)).toBe(true);
  });

  it("escapes what the guest typed in the field", () => {
    const html = helpers.fieldHTML('0101"><img src=x>', "");
    expect(html).toContain('value="0101&quot;&gt;&lt;img src=x&gt;"');
    expect(html).toContain("For your order only");
    expect(html).toContain('type="tel"');
    expect(html).toContain("data-stamps hidden");
  });

  it("builds the staff order: no table, the number in plain digits, one line of details, the name only for pickup", () => {
    const lines = [{ productId: "latte", name: "Latte", qty: 2, options: [{ name: "Milk", value: "Oat" }] }];
    const delivery = helpers.orderBody({ mode: "delivery", phone: "٠١٠١٢٣٤٥٦٧٨", name: "Ali", detail: "12 Nile St,\n  Maadi", building: "Building 1,\n floor 3", lines });
    // the street and area, and the building / floor / apartment, go apart so staff read each under its own label
    expect(delivery).toMatchObject({ mode: "delivery", phone: "01012345678", details: "12 Nile St, Maadi", building: "Building 1, floor 3", customerName: "", items: [{ id: "latte", name: "Latte", quantity: 2, options: ["Milk: Oat"] }] });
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

  it("shows the owner's line then the privacy sentence with loyalty on, in English and Arabic", () => {
    const { helpers } = harness({ rules: false, loyalty: { line } });
    expect(helpers.noteLines({ line })).toEqual(["Collect 8 stamps, get a free coffee", "We only use your number for this order and your stamps."]);
    const html = helpers.fieldHTML("", "");
    expect(html).toContain("Collect 8 stamps, get a free coffee");
    expect(html).toContain("We only use your number for this order and your stamps.");
    const arabic = harness({ rules: false, lang: "ar", loyalty: { line } }).helpers;
    expect(arabic.noteLines({ line })).toEqual([line.ar, "نستخدم رقمك لهذا الطلب وأختامك فقط."]);
  });

  it("shows only the privacy sentence when the owner turned the line off, and 'For your order only' when loyalty is off", () => {
    const { helpers } = harness({ rules: false });
    expect(helpers.noteLines({ line: null })).toEqual(["We only use your number for this order and your stamps."]);
    expect(helpers.noteLines(null)).toEqual(["For your order only"]);
    expect(harness({ rules: false, lang: "ar" }).helpers.noteLines(null)).toEqual(["لطلبك فقط"]);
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
    h.detailsEl.style.height = "300px";
    h.inputs.delete("cart-phone");
    h.observers.find((o) => o.target === h.detailsEl)!.callback([]);
    expect(h.inputs.has("cart-phone")).toBe(true);
    // the target grows by the field's own height (never scrollHeight: a shrinking card would keep its current height)
    expect(h.detailsEl.style.height).toBe("345px");
  });

  it("does nothing on dine-in without loyalty, and nothing without the cart's rules", () => {
    const dine = harness({ mode: "dine_in" });
    expect(dine.html()).toBe("");
    expect(dine.rules.dine_in).toEqual([]);
    const lone = harness({ rules: false });
    expect(lone.html()).toBe("");
    expect(lone.requests).toEqual([]);
  });

  it("sends the order to staff phones once, a second before the countdown opens WhatsApp, and keeps the card token", async () => {
    const h = harness({ store: { "nextap:cart:p1": JSON.stringify({ lines: [{ name: "Latte", qty: 1, options: [] }] }) },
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
    expect(h.requests[0]).toMatchObject({ url: "/api/pager/cafe", keepalive: true,
      body: { mode: "delivery", phone: "01012345678", details: "12 Nile St", building: "Apt 4", instructions: "Gate code 55", note: "No onions, please", items: [{ name: "Latte", quantity: 1 }] } });
    expect(h.store.get("nextap:card:cafe")).toBe("T".repeat(43));
    expect(JSON.parse(h.store.get("nextap:guest")!)).toMatchObject({ phone: "010 1234 5678" });
  });

  it("hands an order the server saved to the cart, which keeps it on the page until staff confirm it", async () => {
    const h = harness({ store: { "nextap:cart:p1": JSON.stringify({ lines: [{ name: "Latte", qty: 1, options: [] }] }) },
      answers: [{ status: 202, body: { orderId: "11111111-1111-4111-8111-111111111111" } }] });
    const kept: [unknown, Record<string, unknown>][] = [];
    h.context.SiteCartSent = (id: unknown, body: Record<string, unknown>) => kept.push([id, body]);
    h.inputs.get("cart-phone")!.value = "01012345678";
    h.receipt().tap();
    await h.context.SiteOrderSending;
    expect(kept).toHaveLength(1);
    expect(kept[0]?.[0]).toBe("11111111-1111-4111-8111-111111111111");
    expect(kept[0]?.[1]).toMatchObject({ mode: "delivery", phone: "01012345678", items: [{ name: "Latte", quantity: 1 }] });

    const refused = harness({ answers: [{ status: 503, body: { error: "staff_unavailable" } }] });
    const none: unknown[] = [];
    refused.context.SiteCartSent = (id: unknown) => { if (id) none.push(id); };   // no id: cart.js keeps nothing
    refused.inputs.get("cart-phone")!.value = "01012345678";
    refused.receipt().tap();
    await refused.context.SiteOrderSending;
    expect(none).toEqual([]);
  });

  it("sends at once on a tap on Open WhatsApp, and never after Cancel or a stopped tap", async () => {
    const tapped = harness({ mode: "pickup" });
    tapped.inputs.get("cart-phone")!.value = "01012345678";
    tapped.receipt().tap();
    await tapped.flush();
    expect(tapped.requests[0]?.body).toMatchObject({ mode: "pickup", customerName: "Mona", details: "Sat 12 Dec, 7:30 PM" });

    const cancelled = harness();
    cancelled.inputs.get("cart-phone")!.value = "01012345678";
    const r = cancelled.receipt();
    r.host.isConnected = false;   // Cancel took the receipt away
    r.tick("1");
    r.tap(true);
    await cancelled.flush();
    expect(cancelled.requests).toEqual([]);
  });

  it("sends nothing for a receipt whose number is missing (the cart would not have let it through)", async () => {
    const h = harness();
    h.inputs.get("cart-phone")!.value = "";
    h.receipt().tap();
    await h.flush();
    expect(h.requests).toEqual([]);
  });

  it("shows the kept count without asking the server, and asks at most once a day", async () => {
    const now = 20 * 864e5;
    const token = "C".repeat(43);
    const kept = { at: now - 3600e3, t: token.slice(-8), card: { state: "card", stamps: 3, stampsNeeded: 8, rewardsReady: 0 } };
    const fresh = harness({ now, store: { "nextap:card:cafe": token, "nextap:stamps:cafe": JSON.stringify(kept) } });
    await fresh.flush();
    expect(fresh.requests).toEqual([]);
    expect(fresh.html()).toContain("You have 3 of 8 stamps. Staff add this order&#39;s stamp");

    const old = harness({ now, store: { "nextap:card:cafe": token, "nextap:stamps:cafe": JSON.stringify({ ...kept, at: now - 2 * 864e5 }) },
      answers: [{ status: 200, body: { state: "card", stamps: 4, stampsNeeded: 8, rewardsReady: 0 } }] });
    await old.flush();
    expect(old.requests).toEqual([{ url: "/api/loyalty/card/cafe", body: { token }, keepalive: undefined }]);
    expect(old.stamps()?.textContent).toBe("You have 4 of 8 stamps. Staff add this order's stamp");
    expect(JSON.parse(old.store.get("nextap:stamps:cafe")!)).toMatchObject({ at: now, card: { stamps: 4 } });
  });

  // Dec 22: a guest keeps one signed card token for every order (4926261), so the token never changes after an order and the
  // count stayed at the old number for a day. The order now marks the kept count out of date instead.
  it("reads the count again after each order with the same card token, until the new stamp shows, at most 3 times", async () => {
    const token = "S".repeat(43);
    const start = 30 * 864e5;
    const at = (stamps: number) => ({ state: "card", stamps, stampsNeeded: 8, rewardsReady: 0 });
    let store: Record<string, string> = { "nextap:card:cafe": token, "nextap:stamps:cafe": JSON.stringify({ at: start, t: token.slice(-8), card: at(1) }) };
    const visit = async (now: number, answer?: number) => {
      const h = harness({ now, store, answers: answer === undefined ? [] : [{ status: 200, body: at(answer) }] });
      await h.flush();
      store = Object.fromEntries(h.store);
      return h;
    };
    const order = (now: number) => {
      const placed = harness({ now, store, mode: "dine_in", loyalty: { line: null } });
      placed.helpers.remember("01012345678", { cardToken: token });
      store = Object.fromEntries(placed.store);
    };
    // three orders, staff stamp each a few minutes after it: the count follows 2, 3, 4
    for (let n = 1; n <= 3; n += 1) {
      const base = start + n * 36e5;
      order(base);
      // a minute later staff have not stamped yet: one read, the count stays, two reads left
      expect((await visit(base + 6e4, n)).requests).toHaveLength(1);
      expect(JSON.parse(store["nextap:stamps:cafe"]!)).toMatchObject({ d: 2, card: { stamps: n } });
      // under five minutes since that read: the kept count shows with no request
      expect((await visit(base + 3 * 6e4)).requests).toEqual([]);
      // the stamp is in: the next read shows it, and the count is good for the day again
      const late = await visit(base + 7 * 6e4, n + 1);
      expect(late.requests).toHaveLength(1);
      expect(late.stamps()?.textContent).toBe(`You have ${n + 1} of 8 stamps. Staff add this order's stamp`);
      expect(JSON.parse(store["nextap:stamps:cafe"]!)).toMatchObject({ d: 0, card: { stamps: n + 1 } });
      expect((await visit(base + 30 * 6e4)).requests).toEqual([]);
    }
    // an order staff never stamp: three reads, five minutes apart at least, then once a day as before
    const base = start + 10 * 36e5;
    order(base);
    let reads = 0;
    for (let minute = 1; minute <= 60; minute += 3) reads += (await visit(base + minute * 6e4, 4)).requests.length;
    expect(reads).toBe(3);
  });

  it("marks the kept count out of date when a delivery order is saved", async () => {
    const token = "T".repeat(43);
    const kept = { at: 1_000_000_000_000, t: token.slice(-8), card: { state: "card", stamps: 2, stampsNeeded: 8, rewardsReady: 0 } };
    const h = harness({ store: { "nextap:card:cafe": token, "nextap:stamps:cafe": JSON.stringify(kept), "nextap:cart:p1": JSON.stringify({ lines: [{ name: "Latte", qty: 1, options: [] }] }) },
      answers: [{ status: 202, body: { orderId: "o1", cardToken: token } }] });
    h.inputs.get("cart-phone")!.value = "010 1234 5678";
    h.receipt().tap();
    await h.flush(); await h.flush();
    expect(JSON.parse(h.store.get("nextap:stamps:cafe")!)).toMatchObject({ d: 3, card: { stamps: 2 } });
    expect(h.helpers.stale(JSON.parse(h.store.get("nextap:stamps:cafe")!), token, kept.at + 4 * 6e4)).toBe(false);
    expect(h.helpers.stale(JSON.parse(h.store.get("nextap:stamps:cafe")!), token, kept.at + 5 * 6e4)).toBe(true);
  });

  it("asks nothing on a phone with no card, and forgets a card the shop no longer knows", async () => {
    const none = harness();
    await none.flush();
    expect(none.requests).toEqual([]);
    const gone = harness({ store: { "nextap:card:cafe": "D".repeat(43) }, answers: [{ status: 404 }] });
    await gone.flush();
    expect(gone.store.has("nextap:card:cafe")).toBe(false);
    expect(gone.stamps()?.hidden).toBe(true);
  });
});

describe("the cart without phone.js", () => {
  const cart = read("cart.js");

  it("loads it only from a tap in the cart while delivery or pickup is shown, or on-site with loyalty on, handing over its rules", () => {
    expect(cart).toContain("const loadPhone = () => typeof window.SitePhone === 'function' && (SITE_RAW.loyalty || !detailsEl.querySelector('#table-number')) && SitePhone(detailsEl.rules = REQUIRED);");
    expect(cart).toContain("cartPage.addEventListener('click', loadPhone);");
    // never as onclick: its false return would cancel every link on the cart page (WhatsApp, call, directions)
    expect(cart).not.toMatch(/\.onclick\s*=/);
    // and the same load starts when the Cart tab opens (the page loses its inert), not only on the first tap inside
    expect(cart).toContain("phoneWatch.observe(cartHost, { attributes: true, attributeFilter: ['inert'] });");
  });

  it("sends an on-site order's number only when filled in, after checking it, and keeps it for next time", () => {
    expect(cart).toContain("if (phoneText && !SitePhone.valid(phoneText))");
    expect(cart).toContain("...(phoneText ? { phone: SitePhone.clean(phoneText) } : {})");
    expect(cart).toContain("SitePhone.remember(phoneText, reply)");
  });

  it("keeps a saved delivery or pickup order like a table order, and waits for its answer before opening WhatsApp", () => {
    expect(cart).toContain("window.SiteCartSent = keepSentOrder;");
    expect(cart).toContain("keepSentOrder(saved, body);");
    expect(cart).toContain("if (!id) return;");
    // added to the list of waiting orders, so an earlier one stays until staff confirm it
    expect(cart).toContain("[].concat(JSON.parse(localStorage.getItem(SENT_KEY) || '[]')), { id, at: Date.now(), body: { ...body, idempotencyKey: undefined } }]");
    expect(cart).toContain("Promise.race([window.SiteOrderSending, new Promise(done => setTimeout(done, 1500))]).finally(() => { location.href = waUrl; });");
  });

  it("asks for no number by itself: until phone.js is in, or if it never loads, Confirm needs only the cart's own fields", () => {
    const required = cart.slice(cart.indexOf("const REQUIRED = {"), cart.indexOf("const rulesFor"));
    expect(required).not.toContain("phone");
    // on-site the number is optional and only read when phone.js put its field in (at Confirm, and for the order code
    // drawn ahead)
    expect(cart.match(/cart-phone/g)).toHaveLength(3);
    expect(cart).toContain("(detailsEl.querySelector('#cart-phone')?.value || '').trim()");
  });
});

describe("the stamp count under an empty cart", () => {
  const cart = read("cart.js");
  const code = cart.slice(cart.indexOf("    const stampsLine = () => {"), cart.indexOf("    const itemsHTML ="));
  const run = (options: { lang?: "en" | "ar"; loyalty?: boolean; kept?: unknown }) => {
    const reads: string[] = [];
    const line = { textContent: "", hidden: true };
    const context: Record<string, unknown> = {
      SITE_RAW: { publicPageSlug: "cafe", ...(options.loyalty === false ? {} : { loyalty: { line: null } }) },
      language: options.lang ?? "en",
      localStorage: { getItem: (k: string) => { reads.push(k); return k === "nextap:stamps:cafe" && options.kept ? JSON.stringify(options.kept) : null; } },
      SiteCopy: { t: (key: string, values?: Record<string, string | number>) => siteCopy(options.lang ?? "en")(key, values) },
      document: { querySelector: (s: string) => (s === "[data-stamps-left]" ? line : null) },
      JSON,
    };
    context.globalThis = context;
    createContext(context);
    runInContext(`${code}; globalThis.stampsLine = stampsLine;`, context);
    return { text: (context.stampsLine as () => string)(), repaint: context.SiteCartStamps as () => void, line, reads };
  };
  const card = (stamps: number, rewardsReady = 0) => ({ at: 1, t: "x", card: { state: "card", stamps, stampsNeeded: 8, rewardsReady, rewardEn: "free latte", rewardAr: "لاتيه مجاني" } });

  it("shows the last known count and a ready reward in English and Arabic, without the staff line, from this phone only", () => {
    expect(run({ kept: card(3) }).text).toBe("You have 3 of 8 stamps");
    expect(run({ kept: card(0, 1) }).text).toBe("You have 0 of 8 stamps · Your free latte is ready");
    expect(run({ lang: "ar", kept: card(3, 1) }).text).toBe("معك 3 من 8 أختام · هديتك جاهزة: لاتيه مجاني");
    expect(run({ kept: card(3) }).reads).toEqual(["nextap:stamps:cafe"]);
    expect(cart).toContain("<p class=\"cart-desc\" data-stamps-left${stampsLine() ? '' : ' hidden'}>${esc(stampsLine())}</p>");
  });

  it("shows nothing with no kept card, a pending card, or loyalty off", () => {
    expect(run({}).text).toBe("");
    expect(run({ kept: { at: 1, t: "x", card: { state: "pending" } } }).text).toBe("");
    expect(run({ kept: { d: 3 } }).text).toBe("");
    expect(run({ loyalty: false, kept: card(3) }).text).toBe("");
  });

  it("is repainted when phone.js reads a new count while the empty cart is open", () => {
    const r = run({ kept: card(5) });
    r.repaint();
    expect(r.line).toEqual({ textContent: "You have 5 of 8 stamps", hidden: false });
    expect(read("phone.js")).toContain("globalThis.SiteCartStamps?.();");
  });
});
