import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";

// The order receipt: cart.js works out what is on it and receipt.js draws it. No test here lays out or draws anything: how it looks
// and how fast it is on a weak phone is for a browser (docs/known-issues/customer-site.md, "The order receipt: rules to keep").
const site = new URL("../../workers/phase1-foundation/public/profile-assets/site/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, site), "utf8");
const cart = read("cart.js"), receipt = read("receipt.js"), sheet = read("site.css");
const slice = (from: string, to: string) => cart.slice(cart.indexOf(from), cart.indexOf(to, cart.indexOf(from)));

describe("the receipt's file", () => {
  // cart.js's own lines on a page whose script elements are only recorded
  const page = (map = "{}") => {
    const added: Array<{ src: string; onerror: () => void }> = [];
    const context: Record<string, unknown> = {
      JSON, Object, document: { getElementById: () => ({ textContent: map }), createElement: () => ({}), body: { appendChild: (script: (typeof added)[number]) => { added.push(script); return script; } } },
      ...Object.fromEntries(["cartPage", "detailsEl", "summaryEl"].map((name) => [name, { addEventListener: () => undefined }])),
    };
    context.window = context;
    createContext(context);
    runInContext(`${slice("    const late = {}", "    // an order sent earlier")}${slice("    const askReceipt = ", "    const plainSlip")}; Object.assign(globalThis, { askReceipt });`, context);
    return { added, context, ask: context.askReceipt as () => void };
  };

  it("is asked for once, under its hashed name, and again only after a dropped download", () => {
    const p = page('{"/profile-assets/site/receipt.js":"/profile-assets/site/receipt.0123456789abcdef.js"}');
    p.ask(); p.ask();
    expect(p.added.map((script) => script.src)).toEqual(["/profile-assets/site/receipt.0123456789abcdef.js"]);
    p.added[0]!.onerror();
    p.ask();
    expect(p.added).toHaveLength(2);
    p.context.SiteReceipt = () => undefined;
    p.added[1]!.onerror();
    p.ask();
    expect(p.added).toHaveLength(2);
  });

  it("comes with the first touch in the cart, never with the page", () => {
    expect(cart).toContain("cartPage.addEventListener('pointerdown', askReceipt, { once: true });");
    expect(read("lazy-loader.js")).not.toContain("receipt");
    expect(sheet).not.toMatch(/\.cf-(?:paper|window|stamp|banner|content)/);
  });

  it("never holds an order back: a plain slip opens in its place, with the same button for WhatsApp and staff phones", () => {
    expect(cart).toContain("(window.SiteReceipt || plainSlip)({");
    const slip = slice("    const plainSlip", "    let receipt = null;");
    for (const hook of ["cf-overlay", "cf-stamp", "cf-total", 'class="cf-done nx-code"', "data-cf-code"]) expect(slip).toContain(hook);
    expect(slip).not.toContain("setTimeout");
  });
});

describe("what the receipt must keep", () => {
  it("keeps the names phone.js and the page tests look for", () => {
    for (const hook of ['class="cf-done"', "data-cf-count", "data-cf-cancel", "data-cf-code", "cf-stamp-row", "'cf-overlay'"]) expect(receipt).toContain(hook);
    expect(receipt).toContain("count.setAttribute('value', count.textContent = left);");
  });

  it("hears a tap before phone.js does, so a pickup time that has passed sends nothing to staff phones", () => {
    const onReceipt = receipt.slice(receipt.indexOf("host.addEventListener('click'"), receipt.indexOf("const inkIn"));
    const onSlip = slice("      host.addEventListener('click'", "      host.onkeydown");
    for (const listener of [onReceipt, onSlip]) {
      expect(listener.trimEnd()).toMatch(/\}, true\);$/);
      expect(listener).toMatch(/if \(o\.gone\(\)\) e\.preventDefault\(\);/);
    }
  });

  it("moves only transform and opacity", () => {
    const film = receipt.slice(receipt.indexOf("// ---- the film"), receipt.indexOf("window.SiteReceipt = "));
    const moved = [...film.matchAll(/[{,]\s*([a-zA-Z]+):/g)].map((match) => match[1]);
    expect(film).toContain("play(q('.cf-paper')");
    for (const name of ["top", "left", "width", "height", "filter", "clipPath", "backgroundColor", "color", "boxShadow"]) expect(moved).not.toContain(name);
  });

  it("draws its paper and stamp only for a guest who starts on the order, a few ms at a time, and nothing in the tap itself", () => {
    expect(cart).toContain("for (const el of [detailsEl, summaryEl]) el.addEventListener('pointerdown', () => window.SiteReceipt?.ahead());");
    expect(receipt).toMatch(/const go = \(\) => \{ const end = performance\.now\(\) \+ SLICE;/);
    const tap = receipt.slice(receipt.indexOf("    o.app.append(host);"), receipt.indexOf("    if (viaWA) {\n      const count"));
    expect(tap).toContain("later([texture, () => inkIn(o.state), hand]);");
  });

  it("lets a guest reach \"Your order is ready\" over it, and leaves Escape to a window on top", () => {
    expect(receipt).toContain("'aria-modal', !document.querySelector('body>.or-top')");
    expect(receipt).toContain("document.querySelectorAll('.or-top :is(a,button)')");
    expect(receipt).toContain("if (document.querySelector('dialog[open]')) return;");
    expect(read("order-ready.js")).toContain("or-top");
  });
});
