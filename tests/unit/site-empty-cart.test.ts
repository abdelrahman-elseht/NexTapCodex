// The empty cart of a returning guest (owner, Dec 22): Order again (empty-cart.js), and what cart.js keeps and when it asks for
// that file and for stamps.js. Runs the page's own catalog adapter and cart helpers with a small stand-in DOM; excludes the
// drawn page (browser checks) and the stamps left (site-stamps.test.ts).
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

function page(input: { lang?: "en" | "ar"; products?: Product[]; offers?: unknown[]; last?: unknown; google?: boolean; asked?: boolean } = {}) {
  const lang = input.lang ?? "en";
  const store = new Map<string, string>();
  const put = (key: string, value: unknown) => { if (value !== undefined) store.set(key, JSON.stringify(value)); };
  put("nextap:last:page-1", input.last); if (input.asked) store.set("nextap:asked:cafe", "1");
  const requests: string[] = [];
  const timers: Array<() => void> = [];
  let empty = true, synced = 0, taps = 0;
  const host = { innerHTML: "", style: {} as Record<string, string>, parentNode: null as unknown, click: (() => undefined) as (e: unknown) => void,
    addEventListener(_type: string, fn: (e: unknown) => void) { host.click = fn; } };
  const again = { on: false };
  const list = { classList: { toggle: (_name: string, on: boolean) => { again.on = on; } }, querySelector: () => (empty ? {} : null), prepend: (node: typeof host) => { node.parentNode = list; } };
  const context: Record<string, unknown> = {
    URL, console,
    document: { documentElement: { lang, dataset: {} }, addEventListener: () => undefined, createElement: () => host,
      querySelector: () => (input.google ? { closest: () => ({ href: "https://g.page/r/cafe/review" }) } : null),
      getElementById: (id: string) => (id === "cart-items" ? list : null) },
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: unknown) => store.set(k, String(v)) },
    setTimeout: (fn: () => void) => timers.push(fn),
    fetch: (url: string) => { requests.push(url); return Promise.reject(new Error("no request expected")); },
    siteTap: () => { taps += 1; },
    Cart: { sync: () => { synced += 1; } },
  };
  context.window = context;
  createContext(context);
  for (const file of ["site/catalog-data.js", "profile-cart-routing.js", "site/cart-order.js"]) runInContext(read(file), context);
  context.SiteCopy = { t: (key: string, values?: Record<string, string | number>) => siteCopy(lang)(key, values) };
  const data = { language: lang, currency: "EGP", publicPageSlug: "cafe", loyalty: { line: null }, media: {},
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
  return { host, list, store, requests, paint, text, context, html: () => host.innerHTML, again: () => again.on, setEmpty: (value: boolean) => { empty = value; },
    tap: () => host.click({ target: { closest: (s: string) => (s === ".cart-again" ? {} : null) } }),
    review: () => { host.click({ target: { closest: (s: string) => (s === "a" ? {} : null) } }); timers.splice(0).forEach((fn) => fn()); }, counts: () => ({ synced, taps }),
    // the saved cart as cart.js reads it back, each line checked against the menu the way the total and the order do
    cart: () => runInContext(`(() => { const lines = SiteCartOrder.fromStored(JSON.parse(localStorage.getItem('nextap:cart:page-1')), Date.now());
      return JSON.stringify(lines.map((l) => SiteCartOrder.itemFromLine(l, PRODUCTS)).map((it) => ({ id: it.productId, qty: it.qty, priceMinor: it.priceMinor, options: it.options, valid: SiteCartOrder.isValidLine(it, PRODUCTS) }))); })()`, context) as string };
}

describe("the last order on the empty bill", () => {
  it("shows the last order and puts it back in the cart at today's prices, with no request", () => {
    const p = page({ last: LAST });
    expect(p.text()).toBe("|Your last order| |2 × Latte|, |1 × Cheese Cake| |Order it again| |");
    p.tap();
    expect(JSON.parse(p.cart())).toEqual([
      { id: "latte", qty: 2, priceMinor: 6000, options: [{ name: "Size", value: "Large" }], valid: true },
      { id: "cake", qty: 1, priceMinor: 9000, options: [], valid: true }]);
    expect(p.counts()).toEqual({ synced: 1, taps: 1 });
    expect(p.requests).toEqual([]);
  });

  it("leaves out a sold-out item, an item that is gone and one whose choice is sold out or gone, and names them", () => {
    const soldOut = page({ last: LAST, products: [latte, { ...cake, soldOutUntilUtc: "2999-01-01T00:00:00Z" }] });
    expect(soldOut.text()).toBe("|Your last order| |2 × Latte| |Sold out or changed: |1 × Cheese Cake|Order it again| |");
    soldOut.tap();
    expect(JSON.parse(soldOut.cart()).map((it: { id: string }) => it.id)).toEqual(["latte"]);
    expect(page({ last: LAST, products: [latte] }).text()).toContain("Sold out or changed: |1 × Cheese Cake|");
    expect(page({ last: LAST, products: [{ ...latte, options: [size({ soldOut: true })] }, cake] }).text()).toContain("Sold out or changed: |2 × Latte|");
    // outside its menu time (menu-times-cart.js): left out too, with why after its name
    const off = page({ last: LAST });
    off.context.SiteCartTimes = { off: (line: { productId: string; name: string }) => line.productId === "cake" && Boolean((line.name += " (Breakfast ended at 12:00 PM)")) };
    off.paint();
    expect(off.text()).toBe("|Your last order| |2 × Latte| |Sold out or changed: |1 × Cheese Cake (Breakfast ended at 12:00 PM)|Order it again| |");
    off.tap();
    expect(JSON.parse(off.cart()).map((it: { id: string }) => it.id)).toEqual(["latte"]);
    const noLarge = { ...latte, options: [{ ...size(), values: [size().values[0]!] }] };
    expect(page({ last: LAST, products: [noLarge, cake] }).text()).toContain("Sold out or changed: |2 × Latte|");
  });

  it("leaves out an item that now asks for a choice the guest never made", () => {
    const p = page({ last: LAST, products: [latte, { ...cake, options: [size()] }] });
    expect(p.text()).toContain("Sold out or changed: |1 × Cheese Cake|");
  });

  it("shows no card when nothing of the order is left, or the kept order is broken", () => {
    expect(page({ last: LAST, products: [{ ...cake, id: "other" }] }).html()).toBe("");
    for (const last of [{ lines: "x" }, "text", { updatedAt: 1, lines: [] }, null]) expect(page({ last }).html()).toBe("");
  });

  it("takes a bundle offer back only when the same offer is still in that place", () => {
    const offer = (title: string) => ({ title, productIds: ["latte", "cake"], priceMinor: 12000, endsAtUtc: "2999-01-01T00:00:00Z" });
    const last = { updatedAt: 1, lines: [line("__bundle_offer_0", "Morning deal", 1, 11000)] };
    expect(page({ last, offers: [offer("Morning deal")] }).text()).toContain("|1 × Morning deal| |Order it again|");
    expect(page({ last, offers: [offer("Night deal")] }).html()).toBe("");
  });

  it("reads an order kept from the English page on the Arabic page", () => {
    const p = page({ lang: "ar", last: LAST });
    expect(p.text()).toBe("|طلبك السابق| |2 × لاتيه|، |1 × تشيز كيك| |اطلبه مرة أخرى| |");
    p.tap();
    expect(JSON.parse(p.cart())[0]).toEqual({ id: "latte", qty: 2, priceMinor: 6000, options: [{ name: "الحجم", value: "كبير" }], valid: true });
  });

  it("escapes names, and each item keeps its own reading direction", () => {
    const p = page({ last: LAST, products: [{ ...latte, title: { en: "<img onerror=x>", ar: "" } }, cake] });
    expect(p.html()).toContain("<bdi>2 × &lt;img onerror=x&gt;</bdi>");
  });

  it("shows the total that was paid then, and takes the empty bill's place only when it has something to show", () => {
    const p = page({ last: { ...LAST, total: "319.20 EGP" } });
    expect(p.text()).toContain("|Your last order|319.20 EGP|");
    expect(p.again()).toBe(true);
    expect(page({ last: LAST, products: [] }).again()).toBe(false);
    // site.css hides the whole bill while an order's card is on the page, so the same order is not sent twice by mistake
    expect(read("site/site.css")).toContain("#cart-orders:empty, .cart-is-empty #cart-orders:not(:empty) ~ *, .cart-more { display: none; }");
  });

  it("asks for the café's Google review once: not after a tap on it, nor where there is none or it was answered before", () => {
    const p = page({ last: LAST, google: true });
    expect(p.html()).toContain('href="https://g.page/r/cafe/review" target="_blank" rel="noopener">Review us on Google</a>');
    p.review();
    expect(p.html()).not.toContain("Review us on Google");
    expect(p.store.get("nextap:asked:cafe")).toBe("1");
    expect(page({ last: LAST, google: true, asked: true }).html()).not.toContain("Review us");
    expect(page({ last: LAST }).html()).not.toContain("Review us");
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

describe("cart.js: the last order it keeps, and when it asks for the file", () => {
  // cart.js's own lines, run on their own: keepLast and keepSentOrder, then paintEmpty
  const slice = (from: string, to: string) => cart.slice(cart.indexOf(from), cart.indexOf(to));
  const run = (endpoint: string | null, items: unknown[]) => {
    const store = new Map<string, string>();
    let asked = 0;
    const context: Record<string, unknown> = { ITEMS: items, LAST_KEY: "nextap:last:page-1", SENT_KEY: "nextap:sent:cafe", SITE_RAW: { publicPageSlug: "cafe" },
      SitePagerRequest: { endpoint: () => endpoint }, lastBill: undefined, saveCart: () => undefined, paintOrder: () => undefined, sentOrders: () => undefined, SiteEmptyCart: () => { asked += 1; },
      localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) } };
    context.window = context;
    createContext(context);
    runInContext(read("site/cart-order.js"), context);
    runInContext(`let lost = {}; ${slice("    const paintEmpty = ", "    let builtFor = null;")}${slice("    const keepLast = ", "    window.SiteCartSent = keepSentOrder;")}; Object.assign(globalThis, { paintEmpty, keepLast, keepSentOrder });`, context);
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
    // leave: Open WhatsApp was tapped; go: the countdown is over (receipt.js, tests/unit/site-receipt.test.ts, calls neither on Cancel)
    const receipt = slice("    const showConfirmReceipt = ", "    // The network's shared order limit");
    expect(receipt).toContain("leave: keepLast,");
    expect(receipt).toContain("go: () => { keepLast(); Promise.race([window.SiteOrderSending");
    expect(receipt.match(/keepLast/g)).toHaveLength(2);
  });

  it("asks for empty-cart.js only on a phone that keeps a last order, and for stamps.js only on one that keeps a count or a card token", () => {
    const r = run("/x", []);
    r.paintEmpty();
    r.store.set("nextap:stamps:cafe", "{}");
    r.paintEmpty();
    expect(r.asked()).toBe(0);
    r.store.set("nextap:last:page-1", "{}");
    r.paintEmpty();
    expect(r.asked()).toBe(1);
    expect(cart).toContain("if (!hasItems) paintEmpty();");
    expect(cart).toContain("if (['stamps', 'card'].some(kept => localStorage.getItem(`nextap:${kept}:${SITE_RAW.publicPageSlug}`))) window.SiteStamps?.();");
  });
});
