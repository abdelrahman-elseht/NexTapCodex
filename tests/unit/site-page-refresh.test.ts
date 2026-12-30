import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { sitePageRefreshScript } from "../../workers/phase1-foundation/src/profile-ui/site/site-page-refresh";
import { sitePreloaderGatedMarkup, sitePreloaderGateScript } from "../../workers/phase1-foundation/src/profile-ui/site/site-body-preloader";
import { renderSitePage } from "../../workers/phase1-foundation/src/profile-ui/site/render-site-page";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";

interface Options {
  type?: string;
  hash?: string;
  /** What sessionStorage holds; "blocked" makes every storage call throw. */
  saved?: Record<string, unknown> | "blocked";
  seen?: boolean;
  look?: string;
  whole?: boolean;
  reduced?: boolean;
  categories?: string[];
  hiddenTab?: number;
  editor?: boolean;
}

/** Runs the refresh script and then the intro gate, as the page does, over a small stand-in for the page. */
function load({ type = "reload", hash = "", saved, seen = true, look = "a", whole = true, reduced = false, categories = ["All", "Coffee", "Bakery"], hiddenTab, editor }: Options = {}) {
  const listeners: Record<string, Array<(event?: unknown) => void>> = {};
  const on = (name: string, fn: (event?: unknown) => void) => { (listeners[name] ??= []).push(fn); };
  const fire = (name: string, target?: unknown, event: object = {}) => [...(listeners[name] ?? [])].forEach((fn) => fn({ target, ...event }));
  const clock = { now: 0 };
  const frames: Array<() => void> = [];
  const view = { whole, open: 0 };
  const loaded: string[] = [];
  const asked: string[] = [];
  const pressed: string[] = [];
  const scripts: object[] = [];
  const faded: string[] = [];
  const store: Record<string, string> = saved && saved !== "blocked" ? { "nextap:place:/b/cafe": JSON.stringify(saved) } : {};
  const page = (max: number) => {
    let top = 0;
    return {
      get scrollTop() { return top; },
      set scrollTop(value: number) { top = Math.min(max, value); },
      querySelector: () => null, querySelectorAll: () => [], getElementsByTagName: () => [], getAnimations: () => [],
    };
  };
  const pages: Record<string, ReturnType<typeof page>> = { "page-home": page(900), "page-catalog": page(600), "page-cart": page(300) };
  const chips = categories.map((label, index) => {
    let on = index === 0;
    return {
      getAttribute: () => String(on),
      querySelector: () => ({ textContent: label }),
      click() { chips.forEach((chip) => chip.press(false)); on = true; pressed.push(label); },
      press(value: boolean) { on = value; },
    };
  });
  const tabs = [0, 1, 2].map((index) => ({ hidden: index === hiddenTab, dataset: { index: String(index) } }));
  const el = { hidden: true, removed: false, isConnected: true, style: {}, dataset: { look }, remove() { this.removed = true; }, addEventListener() {}, getAnimations: () => [] };
  const root = { dataset: (editor ? { nextapEditor: "true" } : {}) as Record<string, string> };
  const face = { get status() { return view.whole ? "loaded" : "loading"; } };
  const storage = {
    getItem: (key: string) => { if (saved === "blocked") throw new Error("blocked"); return store[key] ?? null; },
    setItem: (key: string, value: string) => { if (saved === "blocked") throw new Error("blocked"); store[key] = value; },
  };
  const context: Record<string, unknown> = {
    document: {
      documentElement: root, readyState: "interactive", visibilityState: "visible",
      body: { children: [{ id: "preloader" }, { id: "app", animate: () => faded.push("app") }] },
      fonts: { get status() { return face.status; }, forEach: (fn: (f: typeof face) => void) => fn(face), addEventListener() {}, removeEventListener() {} },
      getElementById: (id: string) => (id === "preloader" ? el : pages[id] ?? null),
      querySelector: (selector: string) => (selector.includes("aria-current") ? tabs[view.open] : tabs[Number(/data-index="(\d)"/.exec(selector)?.[1])]),
      querySelectorAll: (selector: string) => (selector === "#chips .chip" ? chips : selector === "body script[src]" ? scripts : [{ complete: view.whole }]),
      addEventListener: on, removeEventListener() {},
    },
    location: { host: "example.test", pathname: "/b/cafe", hash },
    performance: { now: () => clock.now, getEntriesByType: () => [{ type }] },
    sessionStorage: storage,
    localStorage: { getItem: () => (seen ? "a" : null), setItem() {} },
    history: {},
    innerHeight: 844, innerWidth: 390,
    addEventListener: on,
    removeEventListener: (name: string, fn: (event?: unknown) => void) => { listeners[name] = (listeners[name] ?? []).filter((other) => other !== fn); },
    dispatchEvent() {},
    Event: class { constructor(public type: string) {} },
    matchMedia: () => ({ matches: reduced }),
    getComputedStyle: () => ({ getPropertyValue: () => " visible" }),
    requestAnimationFrame: (fn: () => void) => { frames.push(fn); },
    setTimeout: () => {},
    SiteLazyLoader: {
      loaded: () => [...loaded],
      ensure: (group: string) => { asked.push(group); loaded.push("catalog", group); return Promise.resolve(); },
    },
  };
  runInNewContext(`${sitePageRefreshScript}\n${sitePreloaderGateScript}`, context);
  fire("readystatechange");
  fire("DOMContentLoaded");
  const run = (ms = 16, count = 40) => {
    for (let i = 0; i < count && frames.length; i += 1) { clock.now += ms; frames.shift()!(); }
  };
  const stored = () => JSON.parse(store["nextap:place:/b/cafe"] ?? "null") as Record<string, unknown> | null;
  return { root, el, pages, asked, pressed, scripts, faded, view, run, fire, stored };
}

const menu = () => ({ t: Date.now(), tab: 1, y: 420, at: 2, chip: "Bakery" });

describe("a refresh of the guest page", () => {
  it("opens on the tab, category and scroll place it was left on, unseen until then, with no intro, and fades in", () => {
    const page = load({ saved: menu() });
    expect(page.root.dataset.tab).toBe(1);
    expect(page.root.dataset.loading).toBe("");
    expect(page.el.removed).toBe(true);
    page.run();
    expect(page.asked).toEqual(["catalog"]);
    expect(page.pressed).toEqual(["Bakery"]);
    expect(page.pages["page-catalog"]!.scrollTop).toBe(420);
    expect(page.root.dataset.loading).toBeUndefined();
    expect(page.root.dataset.intro).toBe("off");
    expect(page.faded).toEqual(["app"]);
    expect(page.el.hidden).toBe(true);
  });

  it("starts at Home on a normal visit, when the place is over 30 minutes old, or when the link has a hash", () => {
    for (const options of [{ type: "navigate" }, { type: "back_forward" }, { saved: { ...menu(), t: Date.now() - 31 * 60_000 } }, { hash: "#gc=abc" }]) {
      const page = load({ saved: menu(), ...options });
      page.run();
      expect(page.root.dataset.tab).toBeUndefined();
      expect(page.pressed).toEqual([]);
      expect(page.pages["page-catalog"]!.scrollTop).toBe(0);
    }
    expect(load({ saved: { ...menu(), t: Date.now() - 29 * 60_000 } }).root.dataset.tab).toBe(1);
  });

  it("goes to the nearest place when the category or the tab is gone, or the page is shorter", () => {
    const gone = load({ saved: { ...menu(), at: 5, chip: "Juices", y: 5000 } });
    gone.run();
    expect(gone.pressed).toEqual(["Bakery"]);
    expect(gone.pages["page-catalog"]!.scrollTop).toBe(600);
    expect(gone.root.dataset.loading).toBeUndefined();

    const off = load({ saved: menu(), hiddenTab: 1 });
    off.run();
    expect(off.root.dataset.tab).toBeUndefined();
    expect(off.root.dataset.loading).toBeUndefined();
  });

  it("lets no tap through to the page while it is unseen", () => {
    const page = load({ saved: menu() });
    const stopped: string[] = [];
    const tap = () => page.fire("click", null, { isTrusted: true, stopPropagation: () => stopped.push("tap"), preventDefault() {} });
    tap();
    expect(stopped).toEqual(["tap"]);
    page.run();
    tap();
    expect(stopped).toEqual(["tap"]);
  });

  it("shows a restored cart only when the files the cart added have arrived", () => {
    const page = load({ saved: { ...menu(), tab: 2, y: 0 } });
    const card = {};
    page.scripts.push(card);
    page.run(16);
    expect(page.asked).toEqual(["cart"]);
    expect(page.root.dataset.loading).toBe("");
    page.fire("load", card);
    page.run(16);
    expect(page.root.dataset.loading).toBeUndefined();
  });

  it("keeps the menu's category on another tab without holding that tab for it", async () => {
    const page = load({ saved: { ...menu(), tab: 0, y: 200 } });
    page.run();
    expect(page.pages["page-home"]!.scrollTop).toBe(200);
    await Promise.resolve();
    expect(page.pressed).toEqual(["Bakery"]);
  });

  it("stores the place as the page is left, and not while one is still being put back", () => {
    const visit = load({ type: "navigate" });
    visit.view.open = 2;
    visit.pages["page-cart"]!.scrollTop = 120;
    visit.fire("pagehide");
    expect(visit.stored()).toMatchObject({ tab: 2, y: 120, at: 0, chip: "All" });

    const held = load({ saved: menu() });
    held.fire("pagehide");
    expect(held.stored()).toMatchObject({ tab: 1, y: 420, chip: "Bakery" });
  });

  it("is as before when storage is blocked: Home, and leaving the page raises nothing", () => {
    const page = load({ saved: "blocked" });
    expect(page.root.dataset.tab).toBeUndefined();
    expect(() => page.fire("pagehide")).not.toThrow();
  });

  it("never plays the intro on a reload by a guest who has seen it, and shows what there is after 4 s", () => {
    const page = load({ whole: false });
    page.run(500, 6);
    expect(page.root.dataset.loading).toBe("");
    expect(page.el.hidden).toBe(true);
    page.run(500, 6);
    expect(page.root.dataset.loading).toBeUndefined();
    expect(page.el.hidden).toBe(true);
    expect(page.root.dataset.intro).toBe("off");
  });

  it("plays the intro on a reload as on any visit when the guest has not seen this look", () => {
    for (const options of [{ seen: false }, { look: "b" }]) {
      const page = load(options);
      expect(page.el.hidden).toBe(false);
      expect(page.root.dataset.loading).toBeUndefined();
    }
  });

  it("with reduced motion puts a place back without a fade, and holds nothing when there is none", () => {
    const placed = load({ saved: menu(), reduced: true });
    expect(placed.root.dataset.loading).toBe("");
    placed.run();
    expect(placed.root.dataset.loading).toBeUndefined();
    expect(placed.faded).toEqual([]);
    expect(load({ reduced: true }).root.dataset.loading).toBeUndefined();
  });

  it("leaves the owner's preview alone", () => {
    const page = load({ saved: menu(), editor: true });
    page.run();
    page.fire("pagehide");
    expect(page.root.dataset.tab).toBeUndefined();
    expect(page.root.dataset.loading).toBeUndefined();
    expect(page.stored()).toMatchObject({ chip: "Bakery" });
  });

  it("runs ahead of the gate in the page", () => {
    const at = sitePreloaderGatedMarkup.indexOf(sitePageRefreshScript);
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(sitePreloaderGatedMarkup.indexOf(sitePreloaderGateScript));
  });
});

describe("Top picks at the first frame", () => {
  const until = Date.parse("2999-01-01T00:00:00Z");
  const offer = { id: "o1", productIds: ["p1"], priceMinor: 100, endsAtUtc: new Date(until).toISOString() };
  const withOffers = (offers: unknown[]) => renderSitePage({ ...northsideDemoProfile, liveOffers: { products: [], offers } as never });
  const band = (html: string) => /<section[^>]*id="home-picks"[^>]*>/.exec(html)?.[0];

  it("is written hidden with no live offer, and with the last offer's end when there is one", () => {
    expect(band(withOffers([]))).toContain(" hidden");
    expect(band(withOffers([{ ...offer, endsAtUtc: "2000-01-01T00:00:00Z" }]))).toContain(" hidden");
    expect(band(withOffers([offer]))).toContain(` data-until="${until}"`);
    expect(band(withOffers([offer]))).not.toContain(" hidden");
  });
});
