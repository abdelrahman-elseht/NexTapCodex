// Runs catalog-data.js and catalog.js on the stand-in page (site-menu-fake-dom.ts) for a menu of the given categories, and
// builds a category's page the way the guest's finger on its chip does. Excludes turning and drawing.
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { fakeElement, type FakeElement } from "./site-menu-fake-dom";

const site = "workers/phase1-foundation/public/profile-assets/site/";

/** `menu` is one list of prices (minor units) per category, in the categories' order; an empty list is an empty category. */
export function loadMenu(menu: number[][]) {
  const made: FakeElement[] = [];
  const data = {
    language: "en", currency: "EGP", copy: {},
    catalog: {
      categories: menu.map((_, i) => ({ id: `c${i}`, title: { en: `Category ${i}` }, position: i })),
      products: menu.flatMap((prices, i) => prices.map((priceMinor, n) => ({ id: `p${i}-${n}`, productCode: `P${i}${n}`, title: { en: `Item ${i}.${n}` },
        options: [], position: i * 100 + n, imageAssetId: null, categoryIds: [`c${i}`], priceMinor }))),
    },
    liveOffers: null, media: {}, presentation: {}, settings: { orderModes: [], charges: null, whatsapp: "", business: { name: "", area: "" } },
  };
  const document = new Proxy({
    documentElement: { dataset: {}, lang: "en", dir: "ltr" },
    body: fakeElement(),
    getElementById: (id: string) => (id === "nextap-site-data" ? { textContent: JSON.stringify(data) } : fakeElement()),
    querySelector: () => fakeElement(),
    querySelectorAll: () => [],
    createElement: () => { const node = fakeElement(); made.push(node); return node; },
    createRange: () => ({ createContextualFragment: () => fakeElement() }),
    addEventListener() {},
  }, { get: (object, key) => (key in object ? Reflect.get(object, key) : fakeElement()) });
  const window = { matchMedia: () => ({ matches: true, addEventListener() {} }), addEventListener() {}, requestAnimationFrame: () => 0, siteTap() {} };
  const context = createContext({ document, window, setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame: () => 0,
    getComputedStyle: () => ({ getPropertyValue: () => "" }), addEventListener() {}, navigator: {}, location: { pathname: "/", search: "", hash: "" },
    history: { replaceState() {} }, ResizeObserver: class { observe() {} }, IntersectionObserver: class { observe() {} }, MutationObserver: class { observe() {} } });
  Object.assign(window, context);
  runInContext(readFileSync(`${site}catalog-data.js`, "utf8"), context);
  Object.assign(window, { SiteCatalogData: (context as unknown as { SiteCatalogData: unknown }).SiteCatalogData });
  runInContext(readFileSync(`${site}catalog.js`, "utf8"), context);
  const sections = () => made.filter((node) => String(node.className).startsWith("section tone-"));
  const chips = () => made.filter((node) => node.className === "chip");
  return {
    made,
    /** The page of chip `i` (0 is All), built now unless it already is. */
    page(i: number): FakeElement {
      if (i === (menu.length > 1 ? 0 : 1)) return sections()[0]!;   // the page on screen: with one category, its own
      const before = sections().length;
      chips()[i]!.listeners.pointerdown!.forEach((press) => press({}));
      return sections()[before]!;
    },
  };
}
