// Runs menu-refresh.js (and the loader hook at the end of catalog-data.js) in a vm context with a small stand-in page: a guest
// who keeps the page open gets price and sold-out changes without reloading, at one static-file check, at most a minute apart.
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";

const site = new URL("../../workers/phase1-foundation/public/profile-assets/site/", import.meta.url);
const source = (name: string) => readFileSync(new URL(name, site), "utf8");

const group = (soldOutChoice: boolean) => ({ id: "size", title: { en: "Size" }, required: true, selection: "single",
  values: [{ label: { en: "Large" }, priceMinorDelta: 200, ...(soldOutChoice ? { soldOut: true } : {}) }, { label: { en: "Small" } }] });
const dataFor = (v: string, opts: { latte?: number; soldOut?: boolean; choiceSoldOut?: boolean; drop?: boolean; language?: "en" | "ar" } = {}) => ({
  v, language: opts.language ?? "en", currency: "EGP", media: {}, liveOffers: null, presentation: {}, publicPageSlug: null,
  copy: opts.language === "ar" ? { "Menu updated": "تم تحديث القائمة" } : {},
  catalog: { categories: [{ id: "c1", title: { en: "Coffee" }, position: 1 }], products: [
    ...(opts.drop ? [] : [{ id: "latte", productCode: "latte", title: { en: "Latte" }, priceMinor: opts.latte ?? 100, categoryIds: ["c1"], position: 1,
      options: [group(opts.choiceSoldOut === true)], visible: true, priceVisible: true,
      ...(opts.soldOut ? { soldOutUntilUtc: "2999-01-01T00:00:00Z" } : {}) }]),
    { id: "tea", productCode: "tea", title: { en: "Tea" }, priceMinor: 50, categoryIds: ["c1"], position: 2, options: [], visible: true, priceVisible: true },
  ] },
});
const pageHtml = (data: unknown) => `<html><body><script type="application/json" id="nextap-site-data">${JSON.stringify(data)}</script></body></html>`;

type Listener = (event: unknown) => void;
function openPage(initial = dataFor("aaaaaaaaaaaaaa"), served: { version: string; data: ReturnType<typeof dataFor> } = { version: "aaaaaaaaaaaaaa", data: initial }) {
  const clock = { now: Date.parse("2026-12-16T10:00:00Z") };
  // the page's Date: Date.now() and a bare new Date() are the test's clock, never today's; a date from a value or text is unchanged
  class PageDate extends Date {
    constructor(...parts: unknown[]) { super(...((parts.length ? parts : [clock.now]) as [number])); }
    static override now() { return clock.now; }
  }
  const listeners: Record<string, Listener[]> = { click: [], visibilitychange: [] };
  const calls: string[] = [];
  const appended: Array<{ src?: string }> = [];
  const noted: Array<{ textContent: string; before: string }> = [];
  const removedNotes: unknown[] = [];
  const fetched: string[] = [];
  const inits: unknown[] = [];
  const timers: Array<() => void> = [];
  const repainted: string[] = [];
  // the cart list's line names (cart.js itemsHTML writes each as it.name), and its rebuild watcher (menu-refresh.js mark)
  const cart = { names: [{ textContent: "Latte" }], rebuilt: [] as Array<() => void> };
  const elements: Record<string, unknown> = {
    "nextap-site-data": { textContent: JSON.stringify(initial) },
    "nextap-asset-map": { textContent: JSON.stringify({ "/profile-assets/site/menu-refresh.js": "/profile-assets/site/menu-refresh.0123456789abcdef.js" }) },
    "cart-items": { before: (note: { textContent: string }) => noted.push({ textContent: note.textContent, before: "cart-items" }) },
    "add-cart": { before: (note: { textContent: string }) => noted.push({ textContent: note.textContent, before: "add-cart" }) },
  };
  const element = () => ({ attrs: {} as Record<string, string>, className: "", textContent: "", setAttribute(k: string, v: string) { this.attrs[k] = v; },
    remove() { removedNotes.push(this); } });
  const document = {
    hidden: false, documentElement: { dataset: {} },
    addEventListener: (type: string, handler: Listener) => { (listeners[type] ??= []).push(handler); },
    removeEventListener: (type: string, handler: Listener) => { listeners[type] = (listeners[type] ?? []).filter((item) => item !== handler); },
    getElementById: (id: string) => elements[id] ?? null,
    querySelectorAll: (selector: string) => selector === ".cart-name" ? cart.names : [],
    createElement: () => element(),
    body: { append: (node: { src?: string }) => appended.push(node) },
  };
  const context = createContext({
    document, location: { pathname: "/b/cafe/" }, profileCartRouting: {},
    MutationObserver: class { constructor(fn: () => void) { cart.rebuilt.push(fn); } observe() { /* the stand-in list changes only when a test rebuilds it */ } },
    Date: PageDate,
    setTimeout: (fn: () => void) => { timers.push(fn); return 0; },
    fetch: async (url: string, init?: unknown) => {
      fetched.push(url);
      inits.push(init);
      if (url === "/b/cafe/v") return { ok: true, text: async () => `${served.version}\n` };
      return { ok: true, text: async () => pageHtml(served.data) };
    },
    JSON, Object, Promise, Map, Set, console,
  });
  (context as { window?: unknown; globalThis?: unknown }).window = context;
  (context as { globalThis?: unknown }).globalThis = context;
  runInContext(source("catalog-data.js"), context);
  runInContext(source("cart-order.js"), context);
  // catalog.js's shared state, reduced to what menu-refresh.js touches: PRODUCTS, the cards, the item window and the cart.
  runInContext(`
    const SITE_DATA = SiteCatalogData.embedded();
    const PRODUCTS = SITE_DATA.PRODUCTS;
    const itemSheet = { open: false };
    let current = null;
    const sheetPrice = { firstElementChild: { firstChild: { data: '' } } };
    const productCard = (p) => makeCard(p);
    const syncOptionGroups = () => hook('sync');
    const updatePrice = () => hook('price');
    PRODUCTS.forEach((p) => { p.node = makeCard(p); });
  `, Object.assign(context, {
    hook: (name: string) => calls.push(name),
    makeCard: (p: { id: string; price: number; soldOut?: boolean }) => {
      const photo = { replaceWith: (other: unknown) => { void other; } };
      const card = { id: p.id, label: `${p.id} ${p.price}${p.soldOut ? " sold" : ""}`, childNodes: [photo], classes: new Set<string>(), attrs: {} as Record<string, string>,
        querySelector: () => photo, replaceChildren: (...nodes: unknown[]) => { void nodes; repainted.push(p.id); },
        setAttribute(k: string, v: string) { this.attrs[k] = v; }, getAttribute: () => `${p.id} ${p.price}${p.soldOut ? " sold" : ""}`,
        classList: { toggle: (name: string, on: boolean) => { if (on) card.classes.add(name); else card.classes.delete(name); } } };
      return card;
    },
  }));
  runInContext("window.Cart = { sync: () => hook('cart') };", context);
  const api = context as unknown as { SiteCartOrder: { isValidLine(line: unknown, products: unknown): boolean }; SiteCopy: { t(key: string): string } };
  const read = <T,>(code: string) => runInContext(code, context) as T;
  return { cart, clock, listeners, calls, appended, noted, removedNotes, fetched, inits, timers, repainted, served, context, api, read,
    products: () => read<Array<Record<string, unknown>>>("PRODUCTS"),
    openWindow: (id: string) => runInContext(`itemSheet.open = true; current = PRODUCTS.find((p) => p.id === '${id}');`, context),
    tap: (selector: string) => listeners.click?.forEach((handler) => handler({ target: { closest: (wanted: string) => (wanted.includes(selector) ? {} : null) } })),
    show: () => listeners.visibilitychange?.forEach((handler) => handler({})) };
}
const settle = () => new Promise((resolve) => setImmediate(resolve));
const loadScript = (page: ReturnType<typeof openPage>) => runInContext(source("menu-refresh.js"), page.context);

describe("menu-refresh.js on an open page", () => {
  it("makes one static-file check and fetches no page while the version is unchanged", async () => {
    const page = openPage();
    loadScript(page);
    await settle();
    expect(page.fetched).toEqual(["/b/cafe/v"]);
    expect(page.repainted).toEqual([]);
    expect(page.noted).toEqual([]);
  });

  // The second line is the running "Stop orders" (domain/public-static-version.ts): only the first one is the version, so a
  // stop never makes the page load again. A page published before order times gets one line only, so its older reader is safe.
  it("reads only the first line of a two-line version file as the version, and hands the stops to order-times.js", async () => {
    const stops = '{"delivery":{"from":1,"until":null}}';
    const page = openPage(dataFor("aaaaaaaaaaaaaa"), { version: `aaaaaaaaaaaaaa\n${stops}`, data: dataFor("aaaaaaaaaaaaaa") });
    const told: unknown[] = [];
    (page.context as unknown as { SiteOrderTimes: () => void }).SiteOrderTimes = () => told.push(page.read("SiteVersion[0]"));
    loadScript(page);
    await settle();
    page.clock.now += 60_000;
    page.tap(".tab");
    await settle();
    expect(page.fetched).toEqual(["/b/cafe/v", "/b/cafe/v"]);
    expect(told).toEqual([stops, stops]);
    expect(page.repainted).toEqual([]);
    // lifted: the second line is gone
    page.served.version = "aaaaaaaaaaaaaa";
    page.clock.now += 60_000;
    page.tap(".tab");
    await settle();
    expect(told.at(-1)).toBeUndefined();
  });

  it("keeps order-times.js's ask after a tap on the blocked button to the minute rule", async () => {
    const page = openPage();
    loadScript(page);
    await settle();
    page.read("SiteMenuCheck(1)");
    await settle();
    expect(page.fetched).toEqual(["/b/cafe/v"]);
    page.clock.now += 60_000;
    page.read("SiteMenuCheck(1)");
    await settle();
    expect(page.fetched).toEqual(["/b/cafe/v", "/b/cafe/v"]);
  });

  it("checks at once when phone.js asks at a WhatsApp Confirm, within the minute too, past the browser's own copy of the page", async () => {
    const page = openPage();
    loadScript(page);
    await settle();
    page.served.version = "bbbbbbbbbbbbbb";
    page.served.data = dataFor("bbbbbbbbbbbbbb", { latte: 150 });
    page.tap(".tab");   // under a minute since the last check: nothing is read
    await settle();
    expect(page.fetched).toEqual(["/b/cafe/v"]);
    const check = (page.context as unknown as { SiteMenuCheck: () => void }).SiteMenuCheck;
    check();
    check();   // one is on its way: nothing is read twice
    await settle();
    expect(page.fetched).toEqual(["/b/cafe/v", "/b/cafe/v", "/b/cafe"]);
    expect(page.inits.at(-1)).toEqual({ cache: "no-cache" });
    expect(page.products().find((p) => p.id === "latte")).toMatchObject({ price: 1.5 });
  });

  it("fetches the page once when the version changed and patches prices and sold-out marks in place", async () => {
    const page = openPage(dataFor("aaaaaaaaaaaaaa"), { version: "bbbbbbbbbbbbbb", data: dataFor("bbbbbbbbbbbbbb", { latte: 150, soldOut: true }) });
    const latte = page.products().find((p) => p.id === "latte")!;
    const tea = page.products().find((p) => p.id === "tea")!;
    // a cart line for the latte, valid before and dropped by the existing invalid-line rule after
    const line = { productId: "latte", name: "Latte", priceMinor: 100, options: [{ name: "Size", value: "Small" }] };
    expect(page.api.SiteCartOrder.isValidLine(line, page.products())).toBe(true);
    loadScript(page);
    await settle();
    expect(page.fetched).toEqual(["/b/cafe/v", "/b/cafe"]);
    expect(page.products().find((p) => p.id === "latte")).toBe(latte);
    expect(latte).toMatchObject({ price: 1.5, soldOut: true });
    expect(tea).toMatchObject({ price: 0.5 });
    expect(tea.soldOut).toBeUndefined();
    expect(page.api.SiteCartOrder.isValidLine(line, page.products())).toBe(false);
    expect(page.cart.names.map((name) => name.textContent)).toEqual(["Latte · Sold out"]);
    // only the changed card was repainted, and the cart repainted from the patched data
    expect(page.repainted).toEqual(["latte"]);
    expect(page.calls).toContain("cart");
    expect(page.noted).toEqual([{ textContent: "Menu updated", before: "cart-items" }]);
    page.timers.forEach((fn) => fn());
    expect(page.removedNotes).toHaveLength(1);
  });

  it("keeps \"Sold out\" on a cart line through a rebuilt list, never sends it, and clears it once the item is back", async () => {
    const page = openPage(dataFor("aaaaaaaaaaaaaa"), { version: "bbbbbbbbbbbbbb", data: dataFor("bbbbbbbbbbbbbb", { soldOut: true }) });
    // cart.js's own restore (run at load and by Cart.sync after a menu update), over a saved cart holding the latte
    const cartJs = source("cart.js");
    const restore = cartJs.slice(cartJs.indexOf("    const readSaved = () =>"), cartJs.indexOf("    restore();\n", cartJs.indexOf("    const restore = () =>")));
    const stored: Record<string, string> = {};
    Object.assign(page.context, { localStorage: { getItem: (k: string) => stored[k] ?? null, setItem: (k: string, v: string) => { stored[k] = v; }, removeItem: (k: string) => { delete stored[k]; } } });
    runInContext(`
      const STORAGE_KEY = 'cart';
      const ITEMS = [];
      ${restore}
      window.Cart = { sync: () => { restore(); hook('cart'); } };
    `, page.context);
    runInContext(source("pager-request.js"), Object.assign(page.context, { crypto: { randomUUID: () => "id" } }));
    runInContext(source("../profile-cart-routing.js"), page.context);
    const save = () => { stored.cart = JSON.stringify(page.read<object>("SiteCartOrder.toStored(ITEMS, Date.now())")); };
    page.read("ITEMS.push({ key: 'latte|Small', productId: 'latte', name: 'Latte', qty: 1, options: [{ name: 'Size', value: 'Small' }], price: 1, priceMinor: 100 })");
    save();
    page.read("restore()");
    loadScript(page);
    await settle();
    expect(page.cart.names.map((name) => name.textContent)).toEqual(["Latte · Sold out"]);
    // the guest adds a tea: cart.js pushes the line and rebuilds the list from ITEMS (each name is it.name)
    expect(cartJs).toContain('<p class="cart-name">${esc(it.name)}</p>');
    page.read("ITEMS.push({ key: 'tea', productId: 'tea', name: 'Tea', qty: 1, options: [], price: 0.5, priceMinor: 50 })");
    save();
    page.cart.names = page.read<string[]>("ITEMS.map((it) => it.name)").map((textContent) => ({ textContent }));
    page.cart.rebuilt.forEach((fn) => fn());
    expect(page.cart.names.map((name) => name.textContent)).toEqual(["Latte · Sold out", "Tea"]);
    // out of the total (validItems), and out of the order sent and of the waiter code (both are this body); the saved cart keeps the plain name
    const at = new Date(page.clock.now);
    const total = () => page.read<number>("SiteCartOrder.amounts(ITEMS.filter((it) => SiteCartOrder.isValidLine(it, PRODUCTS)), {}, 'pickup', at).totalMinor");
    Object.assign(page.context, { at });
    expect(total()).toBe(50);
    // the order summary (cart.js paintOrder) hides each line the total leaves out, so its listed amounts add up to the total
    const paint = cartJs.slice(cartJs.indexOf("const valid = SiteCartOrder.isValidLine(it, PRODUCTS);"), cartJs.indexOf("setFlow(srow.querySelector('.cart-sum-price'), lineOf(it));"));
    expect(paint).toContain("srow.hidden = !valid;");
    const listed = page.read<Array<{ priceMinor: number; qty: number }>>("ITEMS.filter((it) => SiteCartOrder.isValidLine(it, PRODUCTS))");
    expect(listed.reduce((sum, it) => sum + it.priceMinor * it.qty, 0)).toBe(total());
    const body = page.read<{ items: Array<{ id: string; name: string }> }>("SitePagerRequest.body({ tableNumber: '3', items: ITEMS })");
    expect(body.items.map((item) => [item.id, item.name])).toEqual([["tea", "Tea"]]);
    expect(JSON.stringify(body)).not.toContain("Sold out");
    expect(stored.cart).not.toContain("Sold out");
    expect(source("group-cart.js")).toContain("l: body.items.map(i => [i.name, i.quantity, i.options || []])");
    // back in stock at the next update: plain name again, counted and sent
    page.read("PRODUCTS.find((p) => p.id === 'latte').soldOut = undefined");
    page.read("window.Cart.sync()");
    page.cart.rebuilt.forEach((fn) => fn());
    expect(page.cart.names.map((name) => name.textContent)).toEqual(["Latte", "Tea"]);
    expect(total()).toBe(150);
    expect(page.read<{ items: Array<{ name: string }> }>("SitePagerRequest.body({ tableNumber: '3', items: ITEMS })").items.map((item) => item.name)).toEqual(["Latte", "Tea"]);
  });

  it("re-prices a restored cart line, saves it and flags it once; a paid option's new price flags an open page too", () => {
    const page = openPage();
    const cartJs = source("cart.js");
    const restore = cartJs.slice(cartJs.indexOf("    const readSaved = () =>"), cartJs.indexOf("    restore();\n", cartJs.indexOf("    const restore = () =>")));
    const stored: Record<string, string> = {};
    Object.assign(page.context, { localStorage: { getItem: (k: string) => stored[k] ?? null, removeItem: (k: string) => { delete stored[k]; } },
      keep: (value: string) => { stored.cart = value; } });
    runInContext(`
      const STORAGE_KEY = 'cart';
      const ITEMS = [];
      const saveCart = () => keep(JSON.stringify(SiteCartOrder.toStored(ITEMS, Date.now())));
      ${restore}
      const run = () => { repriced = false; restore(); return repriced; };
    `, page.context);
    page.read("keep(JSON.stringify(SiteCartOrder.toStored([{ productId: 'latte', name: 'Latte', qty: 2, options: [{ name: 'Size', value: 'Large' }], priceMinor: 90 }], Date.now())))");
    // reload: the saved price was 0.90, the menu says 1.00
    expect(page.read<boolean>("run()")).toBe(true);
    expect(page.read<object>("ITEMS[0]")).toMatchObject({ price: 1, priceMinor: 100 });
    expect(JSON.parse(stored.cart!).lines[0].priceMinor).toBe(100);
    // nothing changed since: no note
    expect(page.read<boolean>("run()")).toBe(false);
    // a paid choice repriced while the page is open (menu-refresh.js patches it, then Cart.sync)
    page.read("PRODUCTS.find((p) => p.id === 'latte').options[0].choices[0].price = 3");
    expect(page.read<boolean>("run()")).toBe(true);
    expect(page.read<boolean>("run()")).toBe(false);
    // the summary's paint writes the note with the total it shows
    expect(cartJs).toContain("if (repriced) sayChanged(computed.totalMinor);");
    // an emptied cart (also a sent order) forgets it, so a check that answered late never shows with the next item
    expect(cartJs).toContain("repriced &&= hasItems;");
  });

  it("reads a bundle offer as sold out once another offer stands in its place", async () => {
    const withOffer = (v: string, title: string, priceMinor: number) => {
      const data = dataFor(v);
      return { ...data, catalog: { ...data.catalog, offers: [{ title, priceMinor, productIds: ["latte", "tea"], endsAtUtc: "2999-01-01T00:00:00Z" }] } };
    };
    for (const [title, soldOut, price] of [["Morning pair", undefined, 2], ["Evening box", true, 1.4]] as const) {
      const page = openPage(withOffer("aaaaaaaaaaaaaa", "Morning pair", 140), { version: "bbbbbbbbbbbbbb", data: withOffer("bbbbbbbbbbbbbb", title, 200) });
      // catalog.js adds each offer to PRODUCTS under its place
      page.read("PRODUCTS.push({ id: '__bundle_offer_0', name: 'Morning pair', price: 1.4, options: [], node: null })");
      loadScript(page);
      await settle();
      const bundle = page.products().find((p) => p.id === "__bundle_offer_0")!;
      expect([bundle.soldOut, bundle.price]).toEqual([soldOut, price]);
    }
  });

  it("greys a choice and an item that went sold out in the open item window, and shows the Arabic note on an Arabic page", async () => {
    const page = openPage(dataFor("aaaaaaaaaaaaaa", { language: "ar" }), { version: "cccccccccccccc", data: dataFor("cccccccccccccc", { language: "ar", choiceSoldOut: true }) });
    page.openWindow("latte");
    loadScript(page);
    await settle();
    const latte = page.products().find((p) => p.id === "latte") as { options: Array<{ choices: Array<{ id: string; soldOut: boolean }> }> };
    expect(latte.options[0]?.choices.map((choice) => choice.soldOut)).toEqual([true, false]);
    expect(page.calls).toEqual(expect.arrayContaining(["sync", "price", "cart"]));
    expect(page.noted).toEqual([{ textContent: "تم تحديث القائمة", before: "add-cart" }]);
  });

  it("marks an item the page no longer lists as sold out", async () => {
    const page = openPage(dataFor("aaaaaaaaaaaaaa"), { version: "dddddddddddddd", data: dataFor("dddddddddddddd", { drop: true }) });
    loadScript(page);
    await settle();
    expect(page.products().find((p) => p.id === "latte")).toMatchObject({ soldOut: true, price: 1 });
  });

  it("checks at most once a minute, on an item or cart tap or when the tab is visible again", async () => {
    const page = openPage();
    loadScript(page);
    await settle();
    page.tap("[data-md-trigger]");
    page.show();
    await settle();
    expect(page.fetched).toEqual(["/b/cafe/v"]);
    page.clock.now += 59_000;
    page.tap(".tab[data-index=\"2\"]");
    await settle();
    expect(page.fetched).toHaveLength(1);
    page.clock.now += 2_000;
    page.tap(".tab[data-index=\"2\"]");
    await settle();
    expect(page.fetched).toHaveLength(2);
    page.clock.now += 61_000;
    page.show();
    await settle();
    expect(page.fetched).toHaveLength(3);
    // a tap elsewhere is not a trigger
    page.clock.now += 61_000;
    page.tap("#nothing");
    await settle();
    expect(page.fetched).toHaveLength(3);
  });

  it("keeps the old page when the check fails or the page still carries the old version", async () => {
    const page = openPage(dataFor("aaaaaaaaaaaaaa"), { version: "eeeeeeeeeeeeee", data: dataFor("aaaaaaaaaaaaaa", { latte: 999 }) });
    loadScript(page);
    await settle();
    expect(page.fetched).toEqual(["/b/cafe/v", "/b/cafe"]);
    expect(page.products().find((p) => p.id === "latte")).toMatchObject({ price: 1 });
    expect(page.noted).toEqual([]);
  });
});

describe("the loader hook at the end of catalog-data.js", () => {
  it("loads menu-refresh.js under its hashed name on the first item or cart tap of a published page, once", () => {
    const page = openPage();
    page.tap("[data-md-trigger]");
    page.tap("[data-md-trigger]");
    expect(page.appended.map((node) => node.src)).toEqual(["/profile-assets/site/menu-refresh.0123456789abcdef.js"]);
  });

  it("loads order-times.js with it only on a page that has order times", () => {
    const page = openPage({ ...dataFor("aaaaaaaaaaaaaa"), settings: { times: { on: 1 } } } as ReturnType<typeof dataFor>);
    page.tap(".tab");
    expect(page.appended.map((node) => node.src)).toEqual(["/profile-assets/site/menu-refresh.0123456789abcdef.js", "/profile-assets/site/order-times.js"]);
  });

  it("loads nothing on a page without a menu version (a preview or demo)", () => {
    const page = openPage(dataFor(undefined as unknown as string));
    page.tap("[data-md-trigger]");
    expect(page.appended).toEqual([]);
  });

  it("ignores taps that are not on an item or the cart tab", () => {
    const page = openPage();
    page.tap(".offer-cta");
    expect(page.appended).toEqual([]);
  });
});
