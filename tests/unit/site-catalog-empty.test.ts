// Runs catalog-data.js and catalog.js in a vm with a permissive fake DOM, to check the catalog's empty message: a page whose
// items can't be shown to customers (no category) says it has no items, and only a search that finds nothing says so.
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";

const site = "workers/phase1-foundation/public/profile-assets/site/";
type Fake = Record<string, unknown> & { listeners: Record<string, Array<(event: unknown) => void>>; textContent: string; hidden: boolean; value: string };

// Every element answers any property: known DOM state is kept, anything else is another element, which can also be
// called as a no-op method returning an element.
function fakeElement(): Fake {
  const byQuery = new Map<string, Fake>();
  const target = Object.assign(() => fakeElement(), {
    listeners: {} as Fake["listeners"], textContent: "", hidden: false, value: "", style: {}, dataset: {}, children: [],
    offsetWidth: 0, offsetHeight: 0, scrollHeight: 0, clientWidth: 0,
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    addEventListener(type: string, fn: (event: unknown) => void) { ((target.listeners[type] ??= [])).push(fn); },
    querySelector(selector: string) { if (!byQuery.has(selector)) byQuery.set(selector, fakeElement()); return byQuery.get(selector); },
    querySelectorAll: () => [],
    getBoundingClientRect: () => ({ top: 0, left: 0, width: 0, height: 0, right: 0, bottom: 0 }),
  }) as unknown as Fake;
  return new Proxy(target, {
    get(object, key) {
      if (key in object || typeof key === "symbol") return Reflect.get(object, key);
      return fakeElement();
    },
  });
}

function loadCatalog(data: unknown) {
  const ids = new Map<string, Fake>(), made: Fake[] = [];
  const make = () => { const node = fakeElement(); made.push(node); return node; };
  const block = { textContent: JSON.stringify(data) };
  const document = new Proxy({
    documentElement: { dataset: {}, lang: "en", dir: "ltr" },
    body: fakeElement(),
    getElementById: (id: string) => {
      if (id === "nextap-site-data") return block;
      if (!ids.has(id)) ids.set(id, fakeElement());
      return ids.get(id);
    },
    querySelector: () => fakeElement(),
    querySelectorAll: () => [],
    createElement: make,
    createRange: () => ({ createContextualFragment: () => fakeElement() }),
    addEventListener() {},
  }, { get: (object, key) => (key in object ? Reflect.get(object, key) : fakeElement()) });
  const window = {
    matchMedia: () => ({ matches: true, addEventListener() {} }),
    addEventListener() {}, requestAnimationFrame: () => 0, siteTap() {},
  };
  const context = createContext({ document, window, setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame: () => 0,
    getComputedStyle: () => ({ getPropertyValue: () => "" }), addEventListener() {}, navigator: {}, location: { pathname: "/", search: "", hash: "" }, history: { replaceState() {} }, SelectPill: { create: () => fakeElement() }, ResizeObserver: class { observe() {} }, IntersectionObserver: class { observe() {} }, MutationObserver: class { observe() {} } });
  Object.assign(window, context);
  runInContext(readFileSync(`${site}catalog-data.js`, "utf8"), context);
  Object.assign(window, { SiteCatalogData: (context as unknown as { SiteCatalogData: unknown }).SiteCatalogData });
  runInContext(readFileSync(`${site}catalog.js`, "utf8"), context);
  const said = (name: string) => made.filter((node) => node.className === name).map((node) => node.textContent);
  return { ids, said };
}

const pageData = (categoryIds: string[]) => ({
  language: "en", currency: "EGP", copy: {},
  catalog: { categories: [{ id: "drinks", title: { en: "Drinks" }, position: 0 }],
    products: [{ id: "tea", productCode: "T", title: { en: "Tea" }, options: [], position: 0, imageAssetId: null, categoryIds, priceMinor: 1250 }] },
  liveOffers: null, media: {}, presentation: {}, settings: { orderModes: [], charges: null, whatsapp: "", business: { name: "", area: "" } },
});

describe("catalog empty message", () => {
  it("says there are no items when the catalog has nothing customers can see, without a search", () => {
    const { said } = loadCatalog(pageData([]));
    expect(said("empty")).toEqual(["No items yet."]);
    expect(said("search-none")).toEqual([]);
  });

  it("says nothing matches only when a search finds nothing", () => {
    const { ids, said } = loadCatalog(pageData(["drinks"]));
    expect(said("empty")).toEqual([]);
    const search = ids.get("search")!;
    search.value = "tea";
    search.listeners.input?.forEach((fn) => fn({ target: search }));
    expect(said("search-none")).toEqual([]);
    search.value = "zzzzzz";
    search.listeners.input?.forEach((fn) => fn({ target: search }));
    expect(said("search-none")).toEqual(["Nothing here called “zzzzzz”"]);
  });
});
