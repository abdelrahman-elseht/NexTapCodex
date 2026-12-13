import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { renderSitePage } from "../../workers/phase1-foundation/src/profile-ui/site/render-site-page";

// Friend codes against the demo page's real menu, with the scripts as the page loads them (catalog-data.js,
// cart-order.js, group-cart.js). Dec 13: a code made from a cart with a bundle offer carried no items at all, because
// group-cart's menu left out the offers that catalog.js adds to the cart's menu; the scanning phone then said the items
// were not on the menu. The codes below were read from the live demo's own QR.
const site = (file: string) => readFileSync(new URL(`../../workers/phase1-foundation/public/profile-assets/site/${file}`, import.meta.url), "utf8");

type Line = { productId: string; name?: string; qty?: number; quantity?: number; priceMinor?: number; options: { name?: string; value?: string }[] };
type Group = {
  toCode: (line: Line) => [number, number, number, number[][]] | undefined;
  fromCode: (code: [number, number, number, number[][]]) => Line | null | false;
  encode: (code: { f: string; t: number; n: string; p: string; l: unknown[] }) => string;
  decode: (text: string) => { n: string; p: string; l: [number, number, number, number[][]][] } | null;
  inkOnly: (px: Uint8ClampedArray) => Uint8ClampedArray;
};

const page = () => {
  const html = renderSitePage(northsideDemoProfile, {});
  const json = /id="nextap-site-data">([\s\S]*?)<\/script>/.exec(html)![1]!;
  const store: Record<string, string> = {};
  const ctx = createContext({
    document: { documentElement: { lang: "en", dataset: {} }, getElementById: (id: string) => (id === "nextap-site-data" ? { textContent: json } : null), querySelector: () => null },
    location: { origin: "https://demo.example", pathname: "/local/preview/site", search: "", hash: "" },
    localStorage: { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: () => undefined },
    addEventListener: () => undefined, TextEncoder, TextDecoder, btoa, atob, crypto, Date, JSON, Math, Uint32Array, Uint8ClampedArray,
  }) as Record<string, unknown> & { SiteGroup: Group; SiteCatalogData: { embedded: () => { PRODUCTS: { id: string }[]; OFFERS: { cartProductId?: string; title: string; options?: { label: string; choices: { label: string }[] }[] }[] } } };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  for (const file of ["catalog-data.js", "cart-order.js", "group-cart.js"]) runInContext(site(file), ctx);
  return ctx;
};

describe("friend codes on the demo menu", () => {
  it("reads the live demo's latte code into the latte with its choices", () => {
    const { SiteGroup } = page();
    const code = SiteGroup.decode("bAhBL-OprHyLZCUxvYWQgdGVzdAsBCZAAAB8BAAGsAQMAAAEAAgA")!;
    expect(code.n).toBe("Load test");
    expect(code.l.map(c => SiteGroup.fromCode(c))).toMatchObject([
      { productId: "honey-oat-latte", quantity: 1, options: [{ name: "Size", value: "Small" }, { name: "Milk", value: "Full cream" }, { name: "Temperature", value: "Hot" }] },
    ]);
  });

  it("the code from the Dec 13 report holds no items at all", () => {
    const { SiteGroup } = page();
    expect(SiteGroup.decode("bAjxz2_xrHyGYAAAA")).toMatchObject({ n: "", p: "", l: [] });
  });

  it("carries a bundle offer from one phone to another", () => {
    const sender = page(), receiver = page();
    const offer = sender.SiteCatalogData.embedded().OFFERS.find(o => o.cartProductId)!;
    const options = (offer.options || []).map(group => ({ name: group.label, value: group.choices[0]!.label }));
    const packed = sender.SiteGroup.toCode({ productId: offer.cartProductId!, qty: 2, options });
    expect(packed).toBeTruthy();
    // after every product, as catalog.js adds the offers to the cart's menu
    expect(packed![0]).toBeGreaterThanOrEqual(sender.SiteCatalogData.embedded().PRODUCTS.length);
    const text = sender.SiteGroup.encode({ f: "0a1b2c3d", t: 1797000000, n: "Me", p: "01004060919", l: [packed] });
    const code = receiver.SiteGroup.decode(text)!;
    expect(code.l.map(c => receiver.SiteGroup.fromCode(c))).toMatchObject([{ productId: offer.cartProductId, name: offer.title, quantity: 2, options }]);
  });

  it("makes no code entry for an item the menu does not have", () => {
    const { SiteGroup } = page();
    expect(SiteGroup.toCode({ productId: "not-on-this-menu", qty: 1, options: [] })).toBeFalsy();
  });
});

describe("the Scan reader's black-and-white frame", () => {
  it("turns the cream card white and the dots black", () => {
    const { SiteGroup } = page();
    const px = new Uint8ClampedArray([255, 250, 240, 255, 90, 40, 30, 255, 250, 243, 228, 255, 61, 10, 28, 255]);
    expect([...SiteGroup.inkOnly(px)]).toEqual([255, 255, 255, 255, 0, 0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 255]);
  });
});
