import { createHash } from "node:crypto";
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
  encode: (code: { f: string; t: number; n: string; p: string; l: unknown[]; g?: string }) => string;
  decode: (text: string) => { n: string; p: string; l: [number, number, number, number[][]][] } | null;
  inkOnly: (px: Uint8ClampedArray) => Uint8ClampedArray;
  merge: (packed: string) => Promise<string>;
};

const page = () => {
  const html = renderSitePage(northsideDemoProfile, {});
  const json = /id="nextap-site-data">([\s\S]*?)<\/script>/.exec(html)![1]!;
  const store: Record<string, string> = {};
  const ctx = createContext({
    store,
    document: { documentElement: { lang: "en", dataset: {}, style: { getPropertyValue: () => "" } }, addEventListener: () => undefined, getElementById: (id: string) => (id === "nextap-site-data" ? { textContent: json } : null), querySelector: () => null },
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

describe("a phone's own friend id", () => {
  it("is made once, as the start of the hash of what never leaves in a code, and marks its codes as its own", async () => {
    const phone = page(), ready = () => (phone.SiteGroup as unknown as (show: "ready") => Promise<void>)("ready");
    await ready();
    const store = phone.store as Record<string, string>, me = JSON.parse(store["nextap:friend"]!) as string;
    expect(me).toMatch(/^[0-9a-f]{96}$/);
    expect(createHash("sha256").update(Buffer.from(me.slice(-32), "hex")).digest("hex")).toBe(me.slice(0, 64));
    await ready();
    expect(JSON.parse(store["nextap:friend"]!)).toBe(me);
    const latte = phone.SiteGroup.toCode({ productId: "honey-oat-latte", qty: 1, options: [] });
    const own = phone.SiteGroup.encode({ f: me.slice(0, 8), t: Math.floor(Date.now() / 1e3), n: "Me", p: "01004060919", l: [latte] });
    expect(own).not.toContain(me.slice(-32));
    expect(await phone.SiteGroup.merge(own)).toBe("This code was already added");
  });
});

describe("a friend's loyalty gift in their code", () => {
  it("is kept with that friend's items on the phone that scans, gone with their next code without it, and read as no item by an older page", async () => {
    const sender = page(), friend = page(), gift = "Zz-_".repeat(11), store = sender.store as Record<string, string>;
    const tea = friend.SiteGroup.toCode({ productId: "honey-oat-latte", qty: 1, options: [] }), at = Math.floor(Date.now() / 1000) - 9;
    const code = (t: number, g?: string) => friend.SiteGroup.encode({ f: "0a1b2c3d", t, n: "Sara", p: "", l: [tea], ...(g ? { g } : {}) });
    const kept = () => (JSON.parse(store[Object.keys(store).find((key) => key.startsWith("nextap:group:"))!]!) as { from: Record<string, { g?: string }> }).from["0a1b2c3d"]!.g;
    expect([await sender.SiteGroup.merge(code(at, gift)), kept()]).toEqual(["Added 1 item from Sara", gift]);
    await sender.SiteGroup.merge(code(at + 5));
    expect(kept()).toBeFalsy();
    expect(sender.SiteGroup.fromCode([65535, 7, 1, [[1, 2]]])).toBeFalsy();
    expect(code(at, gift).length - code(at).length).toBe(52);
  });
});

describe("scanning the same friend's code again", () => {
  it("puts back items taken out of the cart, and is only a repeat while they are all still there", async () => {
    const sender = page(), collector = page();
    const latte = { productId: "honey-oat-latte", qty: 1, options: [{ name: "Size", value: "Small" }, { name: "Milk", value: "Full cream" }, { name: "Temperature", value: "Hot" }] };
    const packed = sender.SiteGroup.encode({ f: "0a1b2c3d", t: Math.floor(Date.now() / 1000), n: "Mona", p: "", l: [sender.SiteGroup.toCode(latte)] });
    const store = collector.store as Record<string, string>;
    const cartKey = () => Object.keys(store).find(k => k.startsWith("nextap:cart:"))!;
    const items = () => JSON.parse(store[cartKey()]!).lines.map((l: { productId: string; qty?: number; quantity?: number }) => [l.productId, l.qty ?? l.quantity]);
    expect(await collector.SiteGroup.merge(packed)).toBe("Added 1 item from Mona");
    expect(items()).toEqual([["honey-oat-latte", 1]]);
    expect(await collector.SiteGroup.merge(packed)).toBe("This code was already added");
    store[cartKey()] = JSON.stringify({ ...JSON.parse(store[cartKey()]!), lines: [] });
    expect(await collector.SiteGroup.merge(packed)).toBe("Put 1 item from Mona back in the cart");
    expect(items()).toEqual([["honey-oat-latte", 1]]);
    expect(await collector.SiteGroup.merge(packed)).toBe("This code was already added");
  });
});

describe("the Scan window", () => {
  it("opens without an earlier friends line, sweeps a line while it looks and turns green when a code is added", () => {
    const source = site("group-cart.js");
    const scan = source.slice(source.indexOf("const scanView"), source.indexOf("const open ="));
    expect(scan).toContain('<div class="gc-cam"><video playsinline muted></video></div><p class="pay-note" data-gc-members></p>');
    expect(scan).toContain("cam.classList.add('gc-ok')");
    expect(source).toMatch(/\.gc-cam::after\{[^}]*animation:gc-scan/);
    expect(source).toMatch(/prefers-reduced-motion:reduce\)\{\.gc-cam::after\{animation:none/);
  });

  it("takes a café's own palette for the scan line, the code's panel and its modules, and keeps the template's gold and burgundy otherwise", () => {
    const source = site("group-cart.js");
    // the custom properties on the html tag exist only for a café on its own palette (site-palette.ts)
    expect(source).toContain("const own = document.documentElement.style.getPropertyValue('--ink-dark').trim();");
    expect(source).toContain("+ (own ? `.gc-cam::after{background:var(--accent);box-shadow:0 0 12px 2px var(--accent)}.gc-qr{background:${own}}` : '')");
    expect(source).toContain(".gc-qr{margin:12px auto 0;padding:14px;border-radius:18px;background:#3d0a1c;");
    expect(source).toContain("const gradient = dark ? { angle: INK.angle, stops: [[0, dark], [0.5, css.getPropertyValue('--ink').trim()], [1, dark]] } : INK;");
    // and the N mark in the code's ink on a café's own palette only (gold-qr-swarm.js inkLogo)
    expect(source).toContain("gradient, inkLogo: !!dark, labels");
  });
});

describe("an added code's flight and buzz", () => {
  it("flies each added item's photo to the cart tab like Add to cart and buzzes on Android", () => {
    const source = site("group-cart.js");
    // the flight is group-after.js's, asked for as the camera opens; group-cart.js names the photos
    const after = site("group-after.js"), landed = after.slice(after.indexOf("const fly ="));
    expect(landed).toContain("navigator.vibrate?.([18, 60, 28])");
    expect(landed).toContain("ghost.className = 'cart-fly'");
    expect(landed).toContain("document.querySelector('.tab[data-index=\"2\"]')");
    expect(landed).toContain("prefers-reduced-motion: reduce");
    expect(source).toContain("fly(from, dialog, flew.slice(0, 4).map(id => menu.find(p => p.id === id)?.photo));");
    expect(source.slice(source.indexOf("const scanView"))).toContain("after(() => {});");
    expect(source).toContain("landed(cam);");
    expect(source).toContain("if (good) landed(dialog.querySelector('[role=\"status\"]'));");
    expect(source.match(/ join\((lines|back)\);/g)).toHaveLength(2);
    expect(source).toContain("flew = list.map(l => l.productId);");
    expect(site("site.css")).toMatch(/\.cart-fly \{[^}]*animation: cart-fly/);
  });
});

describe("the window's place, open and close, and the light QR", () => {
  it("is a sheet from the bottom, morphs from its button and plays the QR at 1x before a sharp still", () => {
    const source = site("group-cart.js");
    expect(site("site.css")).toContain(".gc { box-sizing: border-box; inset: auto 0 0; width: 100%;");
    expect(source).toContain("SiteCopy.t('Share cart with friends')");
    expect(source).toContain("dialog.addEventListener('cancel', e => { e.preventDefault(); hide(); });");
    expect(source).toContain("if (act === 'close') hide();");
    expect(source).toContain("const open = () => { menu(); show(document.querySelector('.cart-group')); };");
    expect(source).toContain("await show(null);");
    expect(source).toContain("ms('--md-open')");
    expect(source).toContain("ms('--md-close')");
    expect(source).toContain("!dialog.animate || matchMedia('(prefers-reduced-motion: reduce)').matches");
    expect(source.match(/dialog\.showModal\(\)/g)).toHaveLength(1);
    expect(source).toContain("const qr = swarmAt(canvas, 1, { value, shown: false, light: true, onSettled: () => requestAnimationFrame(sharp) }, size);");
    expect(source).toContain("swarmAt(still = document.createElement('canvas'), Math.min(2, window.devicePixelRatio || 1), { value, shown: true }, size).paintAt(1e9);");
  });
});

describe("the Scan reader's black-and-white frame", () => {
  it("turns the cream card white and the dots black", () => {
    const { SiteGroup } = page();
    const px = new Uint8ClampedArray([255, 250, 240, 255, 90, 40, 30, 255, 250, 243, 228, 255, 61, 10, 28, 255]);
    expect([...SiteGroup.inkOnly(px)]).toEqual([255, 255, 255, 255, 0, 0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 255]);
  });
});

describe("the Share cart with friends row of the bill", () => {
  it("is a full-width row with a people icon and an arrow, not a small link (owner pick, Dec 28)", () => {
    const cart = site("cart.js");
    expect(cart).toContain('<button class="cart-group" type="button" hidden><svg viewBox="0 0 24 24" aria-hidden="true">');
    expect(cart).toContain("${SiteCopy.t(ROWS[0]?.id ? 'Add another friend' : 'Share cart with friends')}</span>");
    const css = site("site.css");
    expect(css).toContain(".cart-group { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 48px;");
    expect(css).not.toContain("text-decoration: underline; }\n\n  /* icons are the Figma");
  });
});

describe("cart lines: swipe to delete", () => {
  it("swipes a line toward its end to show Delete, and deletes past half the line (owner, Dec 14)", () => {
    const cart = site("cart.js");
    expect(cart).toContain('<button class="cart-swipe-del" type="button" data-remove tabindex="-1" aria-hidden="true">');
    const rows = site("cart-rows.js");
    expect(rows).toContain("if (d > row.offsetWidth / 2) { shift(row, row.offsetWidth, true);");
    // only the delete direction is taken, so a pull the other way still moves the pages
    expect(rows).toContain("if (dx < 0 && !swipe.from) { swipe = null; return; }");
    expect(rows).toContain("e.stopPropagation();   // the pages stay put");
    // without that file (still on its way) a line taken out simply goes
    expect(cart).toMatch(/if \(window\.SiteCartRows\) SiteCartRows\([^;]+, done\); else done\(\);/);
    const css = site("site.css");
    expect(css).toContain(".cart-item { position: relative; box-sizing: border-box; display: flex; gap: var(--space-3); padding: var(--space-3) 0; border-bottom: 1px dotted rgb(0 0 0 / .33); overflow: hidden; touch-action: pan-y; }");
    expect(css).toContain("inset-inline-end: 0; width: max(84px, var(--swipe-d, 0px));");
  });
});
