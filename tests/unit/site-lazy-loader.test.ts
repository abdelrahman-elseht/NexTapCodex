// Runs lazy-loader.js in a vm context with a small fake DOM: each trigger starts the right group, taps wait for their group, and the hit counter stays honest.
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";

const loaderPath = resolve("workers/phase1-foundation/public/profile-assets/site/lazy-loader.js");
const windowsPath = resolve("workers/phase1-foundation/public/profile-assets/site/windows.js");

class Node {
  listeners: Record<string, Array<(event: unknown) => void>> = {};
  parentNode: Node | null = null;
  addEventListener(type: string, fn: (event: unknown) => void) { (this.listeners[type] ??= []).push(fn); }
  appendChild(child: unknown) { return child; }
  dispatch(type: string, event: Record<string, unknown> = {}) { (this.listeners[type] ?? []).forEach((fn) => fn(event)); }
}
class Element extends Node {
  selectors: string[];
  clicks = 0;
  dataset: Record<string, string> = {};
  connected = true;
  constructor(selectors: string[] = []) { super(); this.selectors = selectors; }
  get isConnected() { return this.connected; }
  // Test elements have no ancestors: a control matches only itself.
  closest(selector: string): Element | null {
    const parts = selector.split(", ");
    return this.selectors.some((s) => parts.includes(s)) ? this : null;
  }
  click() { this.clicks += 1; }
  remove() { this.connected = false; }
}
class HTMLElement extends Element {}

function makeHarness() {
  const registry = new Map<string, Element[]>();
  const observers: Array<{ callback: (entries: unknown[]) => void; targets: Element[] }> = [];
  const idle: Array<() => void> = [];
  const timers: Array<() => void> = [];
  const appended: Array<{ src?: string; href?: string; listeners: Node["listeners"]; loaded: boolean; sheet?: boolean }> = [];
  const documentListeners = new Node();
  const windowListeners = new Node();
  const head = new Element(); const body = new Element();

  const document = {
    documentElement: undefined as undefined | { dataset: Record<string, string> },
    readyState: "loading",
    head,
    body,
    addEventListener: (type: string, fn: (e: unknown) => void, options?: unknown) => documentListeners.addEventListener(`${type}${options ? ":capture" : ""}`, fn),
    querySelector: (selector: string) => registry.get(selector)?.[0] ?? null,
    querySelectorAll: (selector: string) => registry.get(selector) ?? [],
    getElementById: () => null,
    createElement: (tag: string) => {
      const el = new HTMLElement();
      const record = { listeners: el.listeners, loaded: false, tag } as { src?: string; href?: string; listeners: Node["listeners"]; loaded: boolean; tag: string; sheet?: boolean };
      Object.defineProperty(el, "src", { set(v: string) { record.src = v; }, get() { return record.src; } });
      Object.defineProperty(el, "href", { set(v: string) { record.href = v; }, get() { return record.href; } });
      (el as unknown as { record: unknown }).record = record;
      appended.push(record as never);
      return el;
    },
  };
  const context = {
    window: null as unknown,
    document,
    performance: { now: () => 0 },
    setTimeout: (fn: () => void) => { timers.push(fn); return timers.length; },
    Element,
    HTMLElement,
    IntersectionObserver: class {
      targets: Element[] = [];
      constructor(public callback: (entries: unknown[]) => void) { observers.push(this as never); }
      observe(el: Element) { this.targets.push(el); }
      unobserve(el: Element) { this.targets = this.targets.filter((t) => t !== el); }
      disconnect() { this.targets = []; }
    },
    requestIdleCallback: (fn: () => void) => { idle.push(fn); },
  } as Record<string, unknown>;
  context.window = context;
  context.addEventListener = (type: string, fn: (e: unknown) => void) => windowListeners.addEventListener(type, fn);
  createContext(context);
  return { vm: context, context, registry, observers, idle, timers, appended, documentListeners, windowListeners, head, body, document };
}

// Fires load on every appended script or stylesheet until none is left pending, so promise chains run to the end.
async function settle(h: ReturnType<typeof makeHarness>) {
  for (let guard = 0; guard < 200; guard += 1) {
    await new Promise((r) => setImmediate(r));
    const next = h.appended.find((r) => !r.loaded);
    if (!next) break;
    next.loaded = true;
    (next.listeners.load ?? []).forEach((fn) => fn({}));
    await new Promise((r) => setImmediate(r));
  }
}

function boot() {
  const h = makeHarness();
  const catalogTab = new HTMLElement(['.tab[data-index="1"]']);
  const cartTab = new HTMLElement(['.tab[data-index="2"]']);
  const wifi = new HTMLElement(['[aria-controls="wifi-sheet"]']);
  h.registry.set('.tab[data-index="1"]', [catalogTab]);
  h.registry.set('.tab[data-index="2"]', [cartTab]);
  h.registry.set('[aria-controls="wifi-sheet"]', [wifi]);
  return { h, catalogTab, cartTab, wifi };
}

async function run(h: ReturnType<typeof makeHarness>) {
  runInContext(await readFile(loaderPath, "utf8"), h.vm);
}

const groupsLoaded = (h: ReturnType<typeof makeHarness>) => (h.context.SiteLazyLoader as { loaded: () => string[] }).loaded();
const scriptNames = (h: ReturnType<typeof makeHarness>) => h.appended.filter((r) => r.src).map((r) => (r.src as string).split("/").pop());

describe("customer lazy loader", () => {
  it("loads the catalog group when the catalog tab becomes visible, in dependency order", async () => {
    const { h, catalogTab } = boot();
    await run(h);
    // the tab observer starts after the intro gate (no preloader in this harness, so on the next timer tick)
    h.timers.forEach((fn) => fn());
    const tabObserver = h.observers.find((o) => o.targets.includes(catalogTab));
    expect(tabObserver).toBeDefined();
    tabObserver!.callback([{ isIntersecting: true, target: catalogTab }]);
    await settle(h);
    expect(scriptNames(h)).toEqual(expect.arrayContaining(["catalog-data.js", "select-pill.js", "morph-dialog.js", "catalog.js"]));
    expect(scriptNames(h).indexOf("catalog-data.js")).toBeLessThan(scriptNames(h).indexOf("catalog.js"));
    expect(h.appended.some((r) => r.href === "/profile-assets/site/site-overlay.css")).toBe(true);
    expect(groupsLoaded(h)).toContain("catalog");
  });

  it("adds the menu times files, before catalog.js, only to a page with menu times", async () => {
    for (const [data, asked] of [['{"catalog":{"products":[]}}', []], ['{"catalog":{"menuTimes":[{"id":"b"}]}}', ["menu-times.js", "menu-times-view.js"]]] as const) {
      const { h, catalogTab } = boot();
      h.document.getElementById = ((id: string) => (id === "nextap-site-data" ? { textContent: data } : null)) as never;
      await run(h);
      h.documentListeners.dispatch("pointerover:capture", { target: catalogTab });
      await settle(h);
      expect(scriptNames(h).filter((name) => name?.startsWith("menu-times"))).toEqual(asked);
      expect(scriptNames(h).indexOf("catalog.js")).toBeGreaterThan(scriptNames(h).indexOf(asked.at(-1) ?? "select-pill.js"));
    }
  });

  it("loads a static export's fingerprinted copies when the page lists them", async () => {
    const { h, catalogTab } = boot();
    const map = { "/profile-assets/site/catalog.js": "/profile-assets/site/catalog.0123456789abcdef.js", "/profile-assets/site/site-overlay.css": "/profile-assets/site/site-overlay.0123456789abcdef.css" };
    h.document.getElementById = ((id: string) => (id === "nextap-asset-map" ? { textContent: JSON.stringify(map) } : null)) as never;
    await run(h);
    h.documentListeners.dispatch("pointerover:capture", { target: catalogTab });
    await settle(h);
    expect(h.appended.some((r) => r.src === map["/profile-assets/site/catalog.js"])).toBe(true);
    expect(h.appended.some((r) => r.src === "/profile-assets/site/catalog-data.js")).toBe(true);   // not listed: plain name
    expect(h.appended.some((r) => r.href === map["/profile-assets/site/site-overlay.css"])).toBe(true);
  });

  it("starts the catalog group on pointer intent over the tab, before the tap lands", async () => {
    const { h, catalogTab } = boot();
    await run(h);
    h.documentListeners.dispatch("pointerover:capture", { target: catalogTab });
    await settle(h);
    expect(groupsLoaded(h)).toContain("catalog");
    expect(h.context.__lazyLog).toEqual(expect.arrayContaining([expect.objectContaining({ group: "catalog", reason: "intent" })]));
  });

  it("starts the Wi-Fi window group by proximity to its control", async () => {
    const { h, wifi } = boot();
    await run(h);
    const io = h.observers.find((o) => o.targets.includes(wifi));
    io!.callback([{ isIntersecting: true, target: wifi }]);
    await settle(h);
    expect(groupsLoaded(h)).toEqual(expect.arrayContaining(["windows", "catalog"]));
    expect(h.context.__lazyLog).toEqual(expect.arrayContaining([expect.objectContaining({ group: "windows", reason: "proximity" })]));
  });

  it("holds a tap on a control whose group is not ready, replays it once loaded, and counts the hit", async () => {
    const { h, catalogTab } = boot();
    await run(h);
    const tap = { target: catalogTab, preventDefault: () => { prevented += 1; }, stopImmediatePropagation: () => {} };
    let prevented = 0;
    h.documentListeners.dispatch("click:capture", tap);
    expect(prevented).toBe(1);
    expect(h.context.__lazyQueueHits).toBe(1);
    expect(catalogTab.clicks).toBe(0);
    await settle(h);
    expect(catalogTab.clicks).toBe(1);
    expect((h.context.SiteLazyLoader as { pending(): number }).pending()).toBe(0);
  });

  it("lets taps through without a hit once their group is loaded", async () => {
    const { h, catalogTab } = boot();
    await run(h);
    h.documentListeners.dispatch("pointerover:capture", { target: catalogTab });
    await settle(h);
    let prevented = 0;
    h.documentListeners.dispatch("click:capture", { target: catalogTab, preventDefault: () => { prevented += 1; }, stopImmediatePropagation: () => {} });
    expect(prevented).toBe(0);
    expect(h.context.__lazyQueueHits).toBe(0);
  });

  it("starts the cart group after catalog loads, so the first Add needs no hold", async () => {
    const { h, catalogTab } = boot();
    await run(h);
    h.documentListeners.dispatch("pointerover:capture", { target: catalogTab });
    await settle(h);
    h.idle.forEach((fn) => fn());
    await settle(h);
    expect(groupsLoaded(h)).toEqual(expect.arrayContaining(["catalog", "cart"]));
    expect(scriptNames(h).indexOf("cart-order.js")).toBeGreaterThan(scriptNames(h).indexOf("catalog.js"));
  });

  it("falls back to idle loading of every group after load, within the idle timeout", async () => {
    const { h } = boot();
    await run(h);
    expect(groupsLoaded(h)).toEqual([]);
    h.windowListeners.dispatch("load", {});
    h.timers.forEach((fn) => fn());
    expect(h.idle.length).toBeGreaterThan(0);
    h.idle.forEach((fn) => fn());
    await settle(h);
    expect(groupsLoaded(h)).toEqual(expect.arrayContaining(["catalog", "windows", "cart"]));
    expect(h.context.__lazyLog).toEqual(expect.arrayContaining([expect.objectContaining({ reason: "idle" })]));
  });
});

describe("customer lazy loader and the intro", () => {
  it("waits for the intro gate's decision and the intro's end before the tab bar counts as visible", async () => {
    const { h, catalogTab } = boot();
    h.document.documentElement = { dataset: { intro: "wait" } };
    await run(h);
    h.timers.forEach((fn) => fn());
    expect(h.observers.some((o) => o.targets.includes(catalogTab))).toBe(false);
    h.document.documentElement.dataset.intro = "run";
    h.windowListeners.dispatch("nextap:intro", {});
    expect(h.observers.some((o) => o.targets.includes(catalogTab))).toBe(false);
    h.document.documentElement.dataset.intro = "off";
    h.windowListeners.dispatch("nextap:intro", {});
    expect(h.observers.some((o) => o.targets.includes(catalogTab))).toBe(true);
  });

  it("loads empty-cart.js only when cart.js asks (window.SiteEmptyCart), then runs it, and never downloads it ahead", async () => {
    const { h } = boot();
    await run(h);
    h.windowListeners.dispatch("load");
    h.timers.forEach((fn) => fn());
    h.idle.forEach((fn) => fn());
    await settle(h);
    expect(h.appended.some((r) => (r.src ?? r.href)?.endsWith("empty-cart.js"))).toBe(false);
    const asked = (h.context.SiteEmptyCart as () => Promise<void>)();
    // the file puts its own function in the loader's place
    let painted = 0;
    h.context.SiteEmptyCart = () => { painted += 1; };
    await settle(h);
    await asked;
    expect(scriptNames(h).filter((name) => name === "empty-cart.js")).toHaveLength(1);
    expect(painted).toBe(1);
  });

  it("loads phone.js only when cart.js asks (window.SitePhone), never with the groups, and tries again after a failed load", async () => {
    const { h } = boot();
    await run(h);
    // the idle fallback and the preload list cover the groups only: phone.js is not among them
    h.windowListeners.dispatch("load");
    h.timers.forEach((fn) => fn());
    h.idle.forEach((fn) => fn());
    await settle(h);
    expect(scriptNames(h)).not.toContain("phone.js");
    expect(h.appended.some((r) => r.href?.endsWith("phone.js"))).toBe(false);
    const sitePhone = h.context.SitePhone as () => Promise<void>;
    // a failed download settles quietly (the cart goes on, WhatsApp only), and the script tag is taken out
    const failed = sitePhone();
    const first = h.appended.filter((r) => r.src?.endsWith("/phone.js"));
    expect(first).toHaveLength(1);
    (first[0]!.listeners.error ?? []).forEach((fn) => fn({}));
    await expect(failed).resolves.toBeUndefined();
    // the next tap asks again: a fresh script, which loads; after that, asking again downloads nothing more
    const retry = sitePhone();
    expect(h.appended.filter((r) => r.src?.endsWith("/phone.js"))).toHaveLength(2);
    await settle(h);
    await expect(retry).resolves.toBeUndefined();
    await sitePhone();
    expect(h.appended.filter((r) => r.src?.endsWith("/phone.js"))).toHaveLength(2);
  });

  it("downloads phone.js beside the cart's files when the page can need it (loyalty, delivery or pickup), once the intro has ended", async () => {
    const cases: Array<[Record<string, unknown>, boolean]> = [
      [{ settings: { orderModes: ["dine_in"] } }, false],
      [{ loyalty: { line: null }, settings: { orderModes: ["dine_in"] } }, true],
      [{ settings: { orderModes: ["dine_in", "delivery"] } }, true],
      [{ settings: { orderModes: ["pickup"] } }, true],
    ];
    for (const [data, expected] of cases) {
      const { h } = boot();
      h.document.documentElement = { dataset: { intro: "run" } };
      h.document.getElementById = ((id: string) => (id === "nextap-site-data" ? { textContent: JSON.stringify(data) } : null)) as never;
      await run(h);
      h.windowListeners.dispatch("load", {});
      h.timers.forEach((fn) => fn());
      const preloads = () => h.appended.filter((r) => r.href?.endsWith("/profile-assets/site/cart.js"));
      expect(preloads()).toHaveLength(0);   // nothing is downloaded ahead while the intro plays
      h.document.documentElement.dataset.intro = "off";
      h.windowListeners.dispatch("nextap:intro", {});
      expect(preloads()).toHaveLength(1);
      expect(h.appended.some((r) => r.href?.endsWith("/profile-assets/site/phone.js"))).toBe(expected);
    }
  });

  it("tries a group again when one of its files fails, without waiting for a tap", async () => {
    const { h, catalogTab } = boot();
    await run(h);
    h.documentListeners.dispatch("pointerover:capture", { target: catalogTab });
    await new Promise((r) => setImmediate(r));
    const sheet = h.appended.find((r) => r.href === "/profile-assets/site/site-overlay.css" && !r.loaded)!;
    sheet.loaded = true;
    (sheet.listeners.error ?? []).forEach((fn) => fn({}));
    await new Promise((r) => setImmediate(r));
    expect(groupsLoaded(h)).toEqual([]);
    h.timers.forEach((fn) => fn());
    await settle(h);
    expect(groupsLoaded(h)).toContain("catalog");
    expect(h.context.__lazyLog).toEqual(expect.arrayContaining([expect.objectContaining({ group: "catalog", reason: "retry" })]));
  });
});

describe("stored Wi-Fi QR image trigger", () => {
  it("primes the stored image and the QR animation script on the Wi-Fi control click or the first form input, not at page load", async () => {
    const source = await readFile(windowsPath, "utf8");
    expect(source).not.toContain('window.addEventListener("load", whenIdle');
    expect(source).toContain('e.target.closest?.(\'[aria-controls="wifi-sheet"]\')) primeQr()');
    expect(source).toContain('wifiForm.addEventListener("input", primeQr, { once: true })');
    expect(source).toMatch(/const primeQr = \(\) => \{\s*primeStoredQr\(\);\s*loadSwarm\(\)/);
  });
});
