// The empty cart of a returning guest (owner, Dec 22): Order again and the stamps left (empty-cart.js), and what cart.js keeps
// and when it asks for that file. Runs the page's own catalog adapter and cart helpers with a small stand-in DOM; excludes the
// drawn page (browser checks) and reading the count from the server (site-phone.test.ts).
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { siteCopy } from "../../workers/phase1-foundation/src/profile-ui/site/site-copy";

const dir = new URL("../../workers/phase1-foundation/public/profile-assets/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, dir), "utf8");
const cart = read("site/cart.js");

type Choice = { label: { en: string; ar: string }; priceMinorDelta?: number; soldOut?: boolean };
type Group = { id: string; title: { en: string; ar: string }; required?: boolean; values: Choice[] };
type Product = { id: string; title: { en: string; ar: string }; priceMinor: number; options?: Group[]; soldOutUntilUtc?: string; visible?: boolean };
const size = (over: Partial<Choice> = {}): Group => ({ id: "size", title: { en: "Size", ar: "الحجم" }, required: true, values: [
  { label: { en: "Small", ar: "صغير" } }, { label: { en: "Large", ar: "كبير" }, priceMinorDelta: 1500, ...over }] });
const latte: Product = { id: "latte", title: { en: "Latte", ar: "لاتيه" }, priceMinor: 6000, options: [size()] };
const cake: Product = { id: "cake", title: { en: "Cheese Cake", ar: "تشيز كيك" }, priceMinor: 9000 };
const line = (productId: string, name: string, quantity: number, priceMinor: number, options: Array<{ name: string; value: string }> = []) => ({ productId, name, quantity, priceMinor, options });
// the last order as cart.js keeps it: at old prices, months ago
const LAST = { updatedAt: Date.now() - 90 * 864e5, lines: [line("latte", "Latte", 2, 5000, [{ name: "Size", value: "Large" }]), line("cake", "Cheese Cake", 1, 8000)] };
const stampCard = (stamps: number, over: Record<string, unknown> = {}) => ({ at: 1, t: "x", card: { state: "card", stamps, stampsNeeded: 8, rewardsReady: 0, rewardEn: "A free coffee", rewardAr: "قهوة مجانية", ...over } });

function page(input: { lang?: "en" | "ar"; products?: Product[]; offers?: unknown[]; last?: unknown; stamps?: unknown; sent?: unknown; loyalty?: boolean } = {}) {
  const lang = input.lang ?? "en";
  const store = new Map<string, string>();
  const put = (key: string, value: unknown) => { if (value !== undefined) store.set(key, JSON.stringify(value)); };
  put("nextap:last:page-1", input.last); put("nextap:stamps:cafe", input.stamps); put("nextap:sent:cafe", input.sent);
  const requests: string[] = [];
  let observer: (() => void) | undefined;
  let empty = true, synced = 0, taps = 0;
  const host = { innerHTML: "", style: {} as Record<string, string>, parentNode: null as unknown, click: (() => undefined) as (e: unknown) => void,
    addEventListener(_type: string, fn: (e: unknown) => void) { host.click = fn; } };
  const list = { parentNode: {}, querySelector: () => (empty ? {} : null), append: (node: typeof host) => { node.parentNode = list; } };
  const context: Record<string, unknown> = {
    URL, console,
    document: { documentElement: { lang, dataset: {} }, addEventListener: () => undefined, createElement: () => host,
      getElementById: (id: string) => (id === "cart-items" ? list : null) },
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) },
    MutationObserver: class { constructor(fn: () => void) { observer = fn; } observe() { /* fired by hand */ } },
    fetch: (url: string) => { requests.push(url); return Promise.reject(new Error("no request expected")); },
    siteTap: () => { taps += 1; },
    Cart: { sync: () => { synced += 1; } },
  };
  context.window = context;
  createContext(context);
  for (const file of ["site/catalog-data.js", "profile-cart-routing.js", "site/cart-order.js"]) runInContext(read(file), context);
  context.SiteCopy = { t: (key: string, values?: Record<string, string | number>) => siteCopy(lang)(key, values) };
  const data = { language: lang, currency: "EGP", publicPageSlug: "cafe", ...(input.loyalty === false ? {} : { loyalty: { line: null } }), media: {},
    catalog: { pageId: "page-1", categories: [{ id: "c", title: "Menu", position: 0 }], offers: input.offers ?? [],
      products: (input.products ?? [latte, cake]).map((product, position) => ({ categoryIds: ["c"], position, ...product })) } };
  context.__nextapSiteData = data;
  context.data = data;
  // catalog.js: the products, then each bundle offer under its cart id
  runInContext("const mapped = SiteCatalogData.map(data, Date.now()); const PRODUCTS = mapped.PRODUCTS; for (const o of mapped.OFFERS) PRODUCTS.push({ id: o.cartProductId, name: o.title, price: o.priceMinor / 100, options: o.options, soldOut: o.soldOut });", context);
  runInContext(read("site/empty-cart.js"), context);
  const paint = context.SiteEmptyCart as () => void;
  paint();
  const text = () => host.innerHTML.replace(/<[^>]*>/g, "|").replace(/\s+/g, " ").replace(/\|+/g, "|");
  return { host, list, store, requests, paint, text, html: () => host.innerHTML, observer: () => observer?.(), setEmpty: (value: boolean) => { empty = value; },
    tap: () => host.click({ target: { closest: (s: string) => (s === ".cart-again" ? {} : null) } }), counts: () => ({ synced, taps }),
    // the saved cart as cart.js reads it back, each line checked against the menu the way the total and the order do
    cart: () => runInContext(`(() => { const lines = SiteCartOrder.fromStored(JSON.parse(localStorage.getItem('nextap:cart:page-1')), Date.now());
      return JSON.stringify(lines.map((l) => SiteCartOrder.itemFromLine(l, PRODUCTS)).map((it) => ({ id: it.productId, qty: it.qty, priceMinor: it.priceMinor, options: it.options, valid: SiteCartOrder.isValidLine(it, PRODUCTS) }))); })()`, context) as string,
    dots: () => ({ all: (host.innerHTML.match(/<i /g) ?? []).length, full: (host.innerHTML.match(/<i [^>]*background/g) ?? []).length }) };
}

describe("Order again", () => {
  it("shows the last order and puts it back in the cart at today's prices, with no request", () => {
    const p = page({ last: LAST });
    expect(p.text()).toBe("|Order again|2 × Latte (Large)|, |1 × Cheese Cake|Add to cart|");
    p.tap();
    expect(JSON.parse(p.cart())).toEqual([
      { id: "latte", qty: 2, priceMinor: 6000, options: [{ name: "Size", value: "Large" }], valid: true },
      { id: "cake", qty: 1, priceMinor: 9000, options: [], valid: true }]);
    expect(p.counts()).toEqual({ synced: 1, taps: 1 });
    expect(p.requests).toEqual([]);
  });

  it("leaves out a sold-out item, an item that is gone and one whose choice is sold out or gone, and names them", () => {
    const soldOut = page({ last: LAST, products: [latte, { ...cake, soldOutUntilUtc: "2999-01-01T00:00:00Z" }] });
    expect(soldOut.text()).toBe("|Order again|2 × Latte (Large)|Left out (sold out or changed): |1 × Cheese Cake|Add to cart|");
    soldOut.tap();
    expect(JSON.parse(soldOut.cart()).map((it: { id: string }) => it.id)).toEqual(["latte"]);
    expect(page({ last: LAST, products: [latte] }).text()).toContain("Left out (sold out or changed): |1 × Cheese Cake|");
    expect(page({ last: LAST, products: [{ ...latte, options: [size({ soldOut: true })] }, cake] }).text()).toContain("Left out (sold out or changed): |2 × Latte (Large)|");
    const noLarge = { ...latte, options: [{ ...size(), values: [size().values[0]!] }] };
    expect(page({ last: LAST, products: [noLarge, cake] }).text()).toContain("Left out (sold out or changed): |2 × Latte (Large)|");
  });

  it("leaves out an item that now asks for a choice the guest never made", () => {
    const p = page({ last: LAST, products: [latte, { ...cake, options: [size()] }] });
    expect(p.text()).toContain("Left out (sold out or changed): |1 × Cheese Cake|");
  });

  it("shows no card when nothing of the order is left, or the kept order is broken", () => {
    expect(page({ last: LAST, products: [{ ...cake, id: "other" }] }).html()).toBe("");
    for (const last of [{ lines: "x" }, "text", { updatedAt: 1, lines: [] }, null]) expect(page({ last }).html()).toBe("");
  });

  it("takes a bundle offer back only when the same offer is still in that place", () => {
    const offer = (title: string) => ({ title, productIds: ["latte", "cake"], priceMinor: 12000, endsAtUtc: "2999-01-01T00:00:00Z" });
    const last = { updatedAt: 1, lines: [line("__bundle_offer_0", "Morning deal", 1, 11000)] };
    expect(page({ last, offers: [offer("Morning deal")] }).text()).toContain("|1 × Morning deal|Add to cart|");
    expect(page({ last, offers: [offer("Night deal")] }).html()).toBe("");
  });

  it("reads an order kept from the English page on the Arabic page", () => {
    const p = page({ lang: "ar", last: LAST });
    expect(p.text()).toBe("|اطلب مرة أخرى|2 × لاتيه (كبير)|، |1 × تشيز كيك|أضف إلى السلة|");
    p.tap();
    expect(JSON.parse(p.cart())[0]).toEqual({ id: "latte", qty: 2, priceMinor: 6000, options: [{ name: "الحجم", value: "كبير" }], valid: true });
  });

  it("escapes names, and each item keeps its own reading direction", () => {
    const p = page({ last: LAST, products: [{ ...latte, title: { en: "<img onerror=x>", ar: "" } }, cake] });
    expect(p.html()).toContain("<bdi>2 × &lt;img onerror=x&gt; (Large)</bdi>");
  });

  it("waits while an order is not confirmed yet, then shows when its card goes", () => {
    const p = page({ last: LAST, sent: [{ id: "a", at: Date.now() - 60e3, body: {} }] });
    expect(p.html()).toBe("");
    p.store.delete("nextap:sent:cafe");
    p.observer();
    expect(p.text()).toContain("|Order again|");
    // an order past its hour no longer counts (sent-order.js drops it)
    expect(page({ last: LAST, sent: [{ id: "a", at: Date.now() - 2 * 36e5, body: {} }] }).text()).toContain("|Order again|");
  });

  it("adds nothing to a cart that has items", () => {
    const p = page({ last: LAST });
    p.host.innerHTML = "";
    p.host.parentNode = null;
    p.setEmpty(false);
    p.paint();
    expect(p.host.parentNode).toBeNull();
  });
});

describe("stamps left to the free item", () => {
  it("says how many are left to the reward by name, with one dot per stamp", () => {
    const p = page({ stamps: stampCard(3) });
    expect(p.text()).toBe("|5 more stamps for a free coffee|Stamps: 3 of 8|");
    expect(p.dots()).toEqual({ all: 8, full: 3 });
    expect(page({ stamps: stampCard(7) }).text()).toContain("|1 more stamp for a free coffee|");
    expect(p.requests).toEqual([]);
  });

  it("counts in Arabic: one, two, three to ten, eleven and more", () => {
    const left = (stamps: number, stampsNeeded = 8) => page({ lang: "ar", stamps: stampCard(stamps, { stampsNeeded }) }).text().split("|")[1];
    expect(left(7)).toBe("باقي لك ختم واحد للحصول على قهوة مجانية");
    expect(left(6)).toBe("باقي لك ختمان للحصول على قهوة مجانية");
    expect(left(5)).toBe("باقي لك 3 أختام للحصول على قهوة مجانية");
    expect(left(0, 10)).toBe("باقي لك 10 أختام للحصول على قهوة مجانية");
    expect(left(0, 11)).toBe("باقي لك 11 ختمًا للحصول على قهوة مجانية");
  });

  it("says a ready reward instead, and keeps the count toward the next one when there is one", () => {
    const ready = page({ stamps: stampCard(0, { rewardsReady: 1 }) });
    expect(ready.text()).toBe("|Your free item is ready: A free coffee|");
    expect(ready.dots().all).toBe(0);
    expect(page({ stamps: stampCard(2, { rewardsReady: 1 }) }).text()).toBe("|Your free item is ready: A free coffee|Stamps: 2 of 8|");
    expect(page({ lang: "ar", stamps: stampCard(0, { rewardsReady: 1 }) }).text()).toBe("|هديتك جاهزة: قهوة مجانية|");
  });

  it("uses the other language's reward name, or a plain word, when one is missing", () => {
    expect(page({ stamps: stampCard(3, { rewardEn: "" }) }).text()).toContain("5 more stamps for قهوة مجانية");
    expect(page({ stamps: stampCard(3, { rewardEn: "", rewardAr: "" }) }).text()).toContain("5 more stamps for your free item");
    expect(page({ lang: "ar", stamps: stampCard(3, { rewardEn: "", rewardAr: "" }) }).text()).toContain("للحصول على هديتك");
    expect(page({ stamps: stampCard(0, { rewardsReady: 1, rewardEn: "", rewardAr: "" }) }).text()).toBe("|Your free item is ready|");
    expect(page({ stamps: stampCard(3, { rewardEn: "BLT sandwich" }) }).text()).toContain("for BLT sandwich");
  });

  it("shows nothing with loyalty off, no count yet, or a pending card", () => {
    expect(page({ loyalty: false, stamps: stampCard(3) }).html()).toBe("");
    for (const stamps of [undefined, { d: 3 }, { at: 1, t: "x", card: { state: "pending" } }]) expect(page({ stamps }).html()).toBe("");
  });

  it("comes after Order again, stays while an order waits, and repaints with a new count", () => {
    const p = page({ last: LAST, stamps: stampCard(3) });
    expect(p.text().indexOf("Order again")).toBeLessThan(p.text().indexOf("5 more stamps"));
    p.store.set("nextap:stamps:cafe", JSON.stringify(stampCard(4)));
    p.paint();
    expect(p.text()).toContain("4 more stamps");
    expect(page({ last: LAST, stamps: stampCard(3), sent: [{ id: "a", at: Date.now(), body: {} }] }).text()).toBe("|5 more stamps for a free coffee|Stamps: 3 of 8|");
    expect(read("site/phone.js")).toContain("globalThis.SiteEmptyCart?.();");
  });
});

describe("cart.js: the last order it keeps, and when it asks for the file", () => {
  // cart.js's own lines, run on their own: keepLast and keepSentOrder, then paintEmpty
  const slice = (from: string, to: string) => cart.slice(cart.indexOf(from), cart.indexOf(to));
  const run = (endpoint: string | null, items: unknown[]) => {
    const store = new Map<string, string>();
    let asked = 0;
    const context: Record<string, unknown> = { ITEMS: items, LAST_KEY: "nextap:last:page-1", SENT_KEY: "nextap:sent:cafe", SITE_RAW: { publicPageSlug: "cafe" },
      SitePagerRequest: { endpoint: () => endpoint }, saveCart: () => undefined, paintOrder: () => undefined, SiteEmptyCart: () => { asked += 1; },
      localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) } };
    context.window = context;
    createContext(context);
    runInContext(read("site/cart-order.js"), context);
    runInContext(`${slice("    const paintEmpty = ", "    let builtFor = null;")}${slice("    const keepLast = ", "    window.SiteCartSent = keepSentOrder;")}; Object.assign(globalThis, { paintEmpty, keepLast, keepSentOrder });`, context);
    return { store, asked: () => asked, last: () => JSON.parse(store.get("nextap:last:page-1") ?? "null") as { lines: Array<{ productId: string }> } | null,
      send: context.keepSentOrder as (id: string | undefined, body: unknown) => void, keepLast: context.keepLast as () => void, paintEmpty: context.paintEmpty as () => void };
  };
  const item = (productId: string, over = {}) => ({ productId, name: productId, qty: 1, options: [], priceMinor: 100, ...over });

  it("keeps an order the server saved, without its sold-out lines, and an emptied cart never overwrites it", () => {
    const r = run("/api/pager/cafe", [item("latte"), item("cake", { out: true })]);
    r.send("order-1", {});
    expect(r.last()!.lines.map((l) => l.productId)).toEqual(["latte"]);
    r.keepLast();   // WhatsApp opens a second after the server's answer emptied the cart
    expect(r.last()!.lines).toHaveLength(1);
  });

  it("does not keep an order that never reached the server, unless the page has no pager and the waiter took it", () => {
    const failed = run("/api/pager/cafe", [item("latte")]);
    failed.send(undefined, {});
    expect(failed.last()).toBeNull();
    const waiter = run(null, [item("latte")]);
    waiter.send(undefined, {});
    expect(waiter.last()!.lines).toHaveLength(1);
  });

  it("keeps a delivery or pickup order as the guest leaves for WhatsApp, not on Cancel", () => {
    expect(slice("const openWhatsApp = () => {", "// Cancel closes the receipt")).toContain("keepLast();");
    expect(slice("host.querySelector('.cf-done').addEventListener('click', (event)", "// countdown: starts only")).toContain("keepLast();");
    expect(slice("cancel.addEventListener('click'", "// Open WhatsApp is a tap")).not.toContain("keepLast");
  });

  it("asks for empty-cart.js only on a phone that keeps a last order or a stamp count", () => {
    const r = run("/x", []);
    r.paintEmpty();
    expect(r.asked()).toBe(0);
    r.store.set("nextap:stamps:cafe", "{}");
    r.paintEmpty();
    r.store.clear();
    r.store.set("nextap:last:page-1", "{}");
    r.paintEmpty();
    expect(r.asked()).toBe(2);
    expect(cart).toContain("if (!hasItems) paintEmpty();");
  });
});
