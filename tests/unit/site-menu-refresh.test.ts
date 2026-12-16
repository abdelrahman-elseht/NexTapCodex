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
  const listeners: Record<string, Listener[]> = { click: [], visibilitychange: [] };
  const calls: string[] = [];
  const appended: Array<{ src?: string }> = [];
  const noted: Array<{ textContent: string; before: string }> = [];
  const removedNotes: unknown[] = [];
  const fetched: string[] = [];
  const timers: Array<() => void> = [];
  const repainted: string[] = [];
  const cartName = { textContent: "Latte" };
  const cartRow = { querySelector: (selector: string) => selector === ".cart-name" ? cartName : null };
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
    querySelectorAll: (selector: string) => selector === ".cart-item" ? [cartRow] : [],
    createElement: () => element(),
    body: { append: (node: { src?: string }) => appended.push(node) },
  };
  const context = createContext({
    document, location: { pathname: "/b/cafe/" }, profileCartRouting: {},
    Date: Object.assign(Object.create(Date), { now: () => clock.now, parse: Date.parse }),
    setTimeout: (fn: () => void) => { timers.push(fn); return 0; },
    fetch: async (url: string) => {
      fetched.push(url);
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
  return { clock, listeners, calls, appended, noted, removedNotes, fetched, timers, repainted, served, context, api, read,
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

  it("fetches the page once when the version changed and patches prices and sold-out marks in place", async () => {
    const page = openPage(dataFor("aaaaaaaaaaaaaa"), { version: "bbbbbbbbbbbbbb", data: dataFor("bbbbbbbbbbbbbb", { latte: 150, soldOut: true }) });
    const latte = page.products().find((p) => p.id === "latte")!;
    const tea = page.products().find((p) => p.id === "tea")!;
    // a cart line for the latte, valid before and dropped by the existing invalid-line rule after
    const line = { productId: "latte", priceMinor: 100, options: [{ name: "Size", value: "Small" }] };
    expect(page.api.SiteCartOrder.isValidLine(line, page.products())).toBe(true);
    loadScript(page);
    await settle();
    expect(page.fetched).toEqual(["/b/cafe/v", "/b/cafe"]);
    expect(page.products().find((p) => p.id === "latte")).toBe(latte);
    expect(latte).toMatchObject({ price: 1.5, soldOut: true });
    expect(tea).toMatchObject({ price: 0.5 });
    expect(tea.soldOut).toBeUndefined();
    expect(page.api.SiteCartOrder.isValidLine(line, page.products())).toBe(false);
    expect(page.read<string>("document.querySelectorAll('.cart-item')[0].querySelector('.cart-name').textContent")).toBe("Latte · Sold out");
    // only the changed card was repainted, and the cart repainted from the patched data
    expect(page.repainted).toEqual(["latte"]);
    expect(page.calls).toContain("cart");
    expect(page.noted).toEqual([{ textContent: "Menu updated", before: "cart-items" }]);
    page.timers.forEach((fn) => fn());
    expect(page.removedNotes).toHaveLength(1);
  });

  it("keeps \"Sold out\" on the cart line after another line is added and the list is rebuilt, and leaves it out of the total", async () => {
    const page = openPage(dataFor("aaaaaaaaaaaaaa"), { version: "bbbbbbbbbbbbbb", data: dataFor("bbbbbbbbbbbbbb", { soldOut: true }) });
    // cart.js's own restore (run at load and by Cart.sync after a menu update), over a saved cart holding the latte
    const cart = source("cart.js");
    const restore = cart.slice(cart.indexOf("    const readSaved = () =>"), cart.indexOf("    restore();\n", cart.indexOf("    const restore = () =>")));
    const stored: Record<string, string> = {};
    Object.assign(page.context, { localStorage: { getItem: (k: string) => stored[k] ?? null, setItem: (k: string, v: string) => { stored[k] = v; }, removeItem: (k: string) => { delete stored[k]; } } });
    runInContext(`
      const STORAGE_KEY = 'cart';
      const ITEMS = [];
      ${restore}
      window.Cart = { sync: () => { restore(); hook('cart'); } };
    `, page.context);
    stored.cart = JSON.stringify(page.read<object>(`SiteCartOrder.toStored([{ productId: 'latte', name: 'Latte', qty: 1, options: [{ name: 'Size', value: 'Small' }], priceMinor: 100 }], Date.now())`));
    page.read("restore()");
    expect(page.read<string[]>("ITEMS.map((it) => it.name)")).toEqual(["Latte"]);
    loadScript(page);
    await settle();
    // the guest adds a tea (cart.js addItem pushes the new line; the list is rebuilt from ITEMS, each name as it.name)
    page.read("ITEMS.push({ key: 'tea', productId: 'tea', name: 'Tea', qty: 1, options: [], price: 0.5, priceMinor: 50 })");
    expect(cart).toContain('<p class="cart-name">${esc(it.name)}</p>');
    expect(page.read<string[]>("ITEMS.map((it) => it.name)")).toEqual(["Latte · Sold out", "Tea"]);
    // the total counts only the lines the catalog still offers (validItems)
    runInContext(source("../profile-cart-routing.js"), Object.assign(page.context, { Date, at: new Date(page.clock.now) }));
    expect(page.read<number>("SiteCartOrder.amounts(ITEMS.filter((it) => SiteCartOrder.isValidLine(it, PRODUCTS)), {}, 'pickup', at).totalMinor")).toBe(50);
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
