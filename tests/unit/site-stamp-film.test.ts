// The winner always gets the free item's QR (owner, Dec 22): the page's own stamps.js starting the real films (stamp-card.js and
// last-stamp.js) when the chest's file is there, fails once, is blocked, comes very late, or the guest presses Skip. The plain
// code that stamp-card.js draws without the chest is rebuilt from its squares and read by the app's own reader. Small stand-in
// DOM and canvas; how the films look, and the chest's own drawing, are browser checks.
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { minifySiteFile } from "../../scripts/build-site-assets.mjs";

const read = (name: string) => readFileSync(new URL(`../../workers/phase1-foundation/public/profile-assets/site/${name}`, import.meta.url), "utf8");
const built = (name: string) => minifySiteFile(name, Buffer.from(read(name))).toString("utf8");
const FILMS: Record<string, string> = { "stamp-card": built("stamp-card.js"), "last-stamp": built("last-stamp.js"), "stamp-sound": built("stamp-sound.js") };
const reader = read("assets/vendor/qr-reader-worker.js"), escapeLine = /globalThis\.SiteEscape = .*;/.exec(read("catalog-data.js"))?.[0] ?? "";
const CODE = "Sample_code-0123456789abcdefABCDEF0123456789", TOKEN = "S".repeat(43), NOW = 40 * 864e5;
const settle = async () => { for (let turn = 0; turn < 3; turn += 1) await new Promise((resolve) => setImmediate(resolve)); };
type Rect = [number, number, number, number, string];

/** Any property reads as a function that does nothing; `known` answers the rest. */
const loose = (known: Record<string, unknown>): Record<string, unknown> => new Proxy(known, { get: (target, key) => key in target ? target[key as string] : key === Symbol.toPrimitive ? undefined : () => undefined });

class Node_ {
  children: Node_[] = []; parent: Node_ | null = null; className = ""; textContent = ""; src = ""; dataset: Record<string, string> = {}; attrs: Record<string, string> = {};
  width = 0; height = 0; clientWidth = 360; clientHeight = 640; rects: Rect[] = []; onclick: (() => void) | null = null; onload: (() => void) | null = null; onerror: (() => void) | null = null;
  style: Record<string, unknown> = { setProperty: () => undefined };
  constructor(public tag: string, private onFocus: (node: Node_) => void) {}
  classList = { add: () => undefined, remove: () => undefined, toggle: (name: string, on: boolean) => { this.attrs[`is-${name}`] = String(on); } };
  append(...nodes: Node_[]) { for (const node of nodes) { node.parent = this; this.children.push(node); } }
  after(node: Node_) { node.parent = this.parent; this.parent?.children.push(node); }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((child) => child !== this); this.parent = null; }
  setAttribute(name: string, value: string) { this.attrs[name] = value; }
  attachShadow() { const root = new Node_("root", this.onFocus); this.append(root); return root; }
  listener: ((event: unknown) => void) | null = null;
  addEventListener(type: string, fn: (event: unknown) => void) { if (type === "click") this.listener = fn; }
  focus() { this.onFocus(this); }
  getContext() {
    let fill: unknown = "";
    const gradient = { addColorStop: () => undefined }, known: Record<string, unknown> = { fillRect: (x: number, y: number, w: number, h: number) => { if (typeof fill === "string") this.rects.push([x, y, w, h, fill]); },
      createLinearGradient: () => gradient, createRadialGradient: () => gradient, createPattern: () => gradient, measureText: () => ({ width: 40 }) };
    const context = loose(known);
    return new Proxy(context, { get: (target, key) => key === "fillStyle" ? fill : target[key as string], set: (target, key, value) => { if (key === "fillStyle") fill = value; else (target as Record<string, unknown>)[key as string] = value; return true; } });
  }
  all(): Node_[] { return [this, ...this.children.flatMap((child) => child.all())]; }
}

/** `chest`: what the network does with each request for last-stamp.js, in order (the last one repeats). */
function page(chest: Array<"ok" | "blocked" | "hangs">, kept: Record<string, unknown> | null = null) {
  let clock = NOW, focused: Node_ | null = null, host: Node_ | null = null, frames: Array<(time: number) => void> = [], timers: Array<{ at: number; fn: () => void }> = [];
  const asked: string[] = [], requests: string[] = [];
  const make = (tag: string) => { const node = new Node_(tag, (to) => { focused = to; }); if (tag === "div" && !host) host = node; return node; };
  const body = make("body"), list = make("ul"), cart = Object.assign(make("section"), { inert: false });
  const store = new Map<string, string>([["nextap:card:cafe", TOKEN]]);
  if (kept) store.set("nextap:stamps:cafe", JSON.stringify(kept));
  const context: Record<string, unknown> = { console, performance: { timeOrigin: NOW - 1e5, now: () => clock }, addEventListener: () => undefined, removeEventListener: () => undefined, TextEncoder, navigator: {}, devicePixelRatio: 2,
    Path2D: class { constructor() { return loose({}); } }, MutationObserver: class { observe() { /* the cart stays open */ } }, ResizeObserver: class { observe() { /* no resize */ } disconnect() { /* none */ } },
    CSSStyleSheet: class { replaceSync() { /* styles are browser checks */ } }, matchMedia: () => ({ matches: false }), getComputedStyle: () => ({ fontFamily: "Poppins", getPropertyValue: () => "" }),
    requestAnimationFrame: (fn: (time: number) => void) => frames.push(fn), cancelAnimationFrame: () => { frames = []; }, setTimeout: (fn: () => void, ms: number) => timers.push({ at: clock + ms, fn }),
    localStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value), removeItem: (key: string) => store.delete(key) },
    fetch: async () => { requests.push("card"); throw new Error("offline"); }, __nextapSiteData: { publicPageSlug: "cafe", loyalty: { line: null }, settings: { business: { name: "Cafe" } } }, SiteCopy: { t: (key: string) => key }, __now: () => clock };
  context.window = context.self = context;
  context.document = { documentElement: { lang: "en", dataset: {} }, body, hidden: false, activeElement: null, fonts: { load: async () => [] }, addEventListener: () => undefined, removeEventListener: () => undefined,
    createElement: make, querySelector: () => null, getElementById: (id: string) => ({ "cart-items": Object.assign(list, { querySelector: () => null }), "page-cart": cart } as Record<string, unknown>)[id] ?? null };
  createContext(context);
  runInContext("Date.now = () => __now();", context);
  runInContext(escapeLine, context);
  const append = body.append.bind(body);
  body.append = (...nodes: Node_[]) => {
    append(...nodes);
    for (const node of nodes) if (node.tag === "script") {
      const name = /site\/([a-z-]+)\.js$/.exec(node.src)![1]!;
      asked.push(name);
      const net = name === "last-stamp" ? chest[Math.min(asked.filter((one) => one === name).length, chest.length) - 1] : "ok";
      if (net === "ok") setImmediate(() => { runInContext(FILMS[name]!, context); node.onload?.(); });
      else if (net === "blocked") setImmediate(() => node.onerror?.());
    }
  };
  runInContext(read("stamps.js"), context);
  const nodes = () => body.all();
  return { asked, requests, stamps: context.SiteStamps as (reply?: unknown, at?: number) => void,
    kept: () => JSON.parse(store.get("nextap:stamps:cafe")!) as Record<string, unknown>,
    /** Runs the page's clock at 60 frames a second. */
    run: async (seconds: number) => { for (let frame = 0; frame < seconds * 60; frame += 1) { clock += 1000 / 60; const due = timers.filter((timer) => timer.at <= clock); timers = timers.filter((timer) => timer.at > clock); for (const timer of due) timer.fn();
      const now = frames; frames = []; for (const fn of now) fn(clock); if (frame % 6 === 0) await settle(); } await settle(); },
    press: (text: string) => nodes().find((node) => node.tag === "button" && node.textContent === text)!.onclick!(),
    /** A tap on Show my code in the stamps card under the empty cart. */
    showCode: () => host!.listener!({ target: { closest: () => ({}) } }),
    film: () => { const root = nodes().find((node) => node.className === "r"); return root && { at: root.dataset.at, plate: root.attrs["is-plate"], picture: nodes().find((node) => node.className === "stamp"), words: root.all().filter((node) => node.tag === "p").map((node) => node.textContent), focused: focused?.textContent }; } };
}

/** The plain code as pixels: the squares drawn on its white panel, read by the app's own reader. */
function readPlate(picture: Node_): string | null {
  const { width, height } = picture, data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (const [x, y, w, h, fill] of picture.rects) if (fill !== "#fff") for (let b = y; b < y + h; b += 1) for (let a = x; a < x + w; a += 1) data.set([20, 10, 10, 255], (b * width + a) * 4);
  const replies: Array<{ data: string | null }> = [], self: { onmessage?: (event: { data: unknown }) => void; postMessage: (message: never) => void } = { postMessage: (message) => replies.push(message) };
  runInContext(reader, createContext({ self, Uint8ClampedArray, Math, Error, Array, Object, Number, String }));
  self.onmessage!({ data: { id: 1, type: "decode", data: { data, width, height } } });
  return replies[0]!.data;
}
const card = (stamps: number, rewardsReady = 0) => ({ state: "card", stamps, stampsNeeded: 5, rewardsReady, rewardEn: "A free coffee", rewardAr: "" });
const four = { at: NOW, t: TOKEN.slice(-8), card: card(4), d: 0 };
const win = async (p: ReturnType<typeof page>, reply: Record<string, unknown> = { code: CODE }) => { p.stamps({ card: card(0, 1), won: true, ...reply }, NOW); await settle(); };

describe("the free item's QR after the last stamp", () => {
  it("comes out of the chest when its file loads, asked for once", async () => {
    const p = page(["ok"], four);
    await win(p);
    await p.run(9);
    expect(p.asked).toEqual(["stamp-card", "stamp-sound", "last-stamp"]);
    expect(p.film()).toMatchObject({ at: "done", plate: "false", focused: "Done" });
    expect(p.film()!.picture!.attrs["aria-label"]).toContain("QR code for the cashier");
    expect(p.film()!.words).toContain("Show this code to the cashier");
  });

  it("is asked for once more when the first download drops, and then comes out of the chest", async () => {
    const p = page(["blocked", "ok"], four);
    await win(p);
    await p.run(9);
    expect(p.asked).toEqual(["stamp-card", "stamp-sound", "last-stamp", "last-stamp"]);
    expect(p.film()).toMatchObject({ at: "done", plate: "false" });
    expect(p.film()!.words).toContain("Show this code to the cashier");
  });

  for (const [name, network, seconds] of [["is blocked", ["blocked"], 5], ["never arrives", ["hangs"], 9]] as const) {
    it(`is drawn plainly, and reads, when the chest's file ${name}`, async () => {
      const p = page([...network], four);
      await win(p);
      await p.run(seconds);
      const film = p.film()!;
      expect(film).toMatchObject({ at: "done", plate: "true", focused: "Done" });
      expect(readPlate(film.picture!)).toBe(CODE);
      expect(film.words).toContain("Show this code to the cashier");
      // still kept behind Show my code after Done
      p.press("Done");
      await p.run(1);
      expect(p.film()).toBeUndefined();
      expect(p.kept()).toMatchObject({ code: CODE });
      expect(p.kept().news).toBeUndefined();
      // the tap asks whether it still works; with no network the code shows all the same
      expect(p.requests).toEqual([]);
      p.showCode();
      await settle();
      await p.run(2);
      expect(p.film()).toMatchObject({ at: "done", plate: "true" });
      expect(p.requests).toEqual(["card"]);
      expect(readPlate(p.film()!.picture!)).toBe(CODE);
    });
  }

  it("is there at once when the guest presses Skip before the chest's file is in", async () => {
    const p = page(["hangs"], four);
    await win(p);
    await p.run(0.5);
    p.press("Skip");
    expect(readPlate(p.film()!.picture!)).toBe(CODE);
  });

  it("without a code on this phone, sends the guest to the cart, where the ways to get the gift are, chest or not", async () => {
    for (const network of ["ok", "blocked"] as const) {
      const p = page([network], four);
      await win(p, {});
      await p.run(9);
      expect(p.film()!.at).toBe("done");
      expect(p.film()!.words.join(" ")).toContain("Open your cart to get it");
      expect(p.film()!.words.join(" ")).not.toContain("Show this code");
    }
  });

  it("a stamp that does not finish the card asks for no chest", async () => {
    const p = page(["ok"], { ...four, card: card(2) });
    p.stamps({ card: card(3) }, NOW);
    await settle();
    await p.run(4);
    expect(p.asked).toEqual(["stamp-card", "stamp-sound"]);
    expect(p.film()!.at).toBe("done");
    expect(p.film()!.words).toContain("2 more stamps for a free coffee");
  });
});
