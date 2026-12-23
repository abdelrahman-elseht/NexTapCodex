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
    const added: Array<{ src: string; async: boolean; onerror: () => void }> = [];
    const taps: Record<string, Array<() => void>> = { cartPage: [], detailsEl: [], summaryEl: [] };
    const context: Record<string, unknown> = {
      JSON, Object, document: { getElementById: () => ({ textContent: map }), createElement: () => ({}), body: { appendChild: (script: (typeof added)[number]) => { added.push(script); return script; } } },
      ...Object.fromEntries(Object.entries(taps).map(([name, heard]) => [name, { addEventListener: (_type: string, hear: () => void) => heard.push(hear) }])),
    };
    context.window = context;
    createContext(context);
    runInContext(`${slice("    const late = {}", "    // an order sent earlier")}${slice("    const askReceipt = ", "    const plainSlip")}; Object.assign(globalThis, { askReceipt });`, context);
    const touch = (name: "cartPage" | "detailsEl" | "summaryEl") => taps[name]!.forEach((hear) => hear());
    return { added, context, touch, ask: context.askReceipt as () => void };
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

  const PAPER = ["receipt", "paper-sound", "crumple", "receipt-away"].map((name) => `/profile-assets/site/${name}.js`);

  it("brings the sounds, ball and bin at the first touch of the order's details or summary, after itself, and none with the page", () => {
    const p = page('{"/profile-assets/site/crumple.js":"/profile-assets/site/crumple.0123456789abcdef.js"}');
    expect(p.added).toEqual([]);
    p.touch("cartPage");   // a guest who only changes a quantity gets none of the three
    expect(p.added.map((script) => script.src)).toEqual(PAPER.slice(0, 1));
    p.touch("detailsEl"); p.touch("summaryEl");
    expect(p.added.map((script) => script.src.replace(".0123456789abcdef", ""))).toEqual(PAPER);
    expect(p.added[2]!.src).toContain("0123456789abcdef");
    // receipt.js keeps its place in the queue; a stalled one of the three holds back no script asked for after it
    expect(p.added.map((script) => script.async)).toEqual([false, true, true, true]);
    p.added[2]!.onerror();
    p.touch("summaryEl");
    expect(p.added.slice(4).map((script) => script.src)).toEqual(["/profile-assets/site/crumple.0123456789abcdef.js"]);
  });

  it("is still asked for first when the very first touch in the cart is on the details", () => {
    const p = page();
    p.touch("detailsEl");   // the details hear it before the cart page does
    p.touch("cartPage");
    expect(p.added.map((script) => script.src)).toEqual(PAPER);
  });

  // the Confirm listener of cart.js on a made-up table order, its request never answered
  const confirm = (sound: boolean) => {
    const heard: string[] = [];
    let tap: (event: unknown) => Promise<void> = async () => undefined;
    const element = () => ({ hidden: false, textContent: "", value: "7", removeAttribute: () => undefined, setAttribute: () => undefined });
    const context: Record<string, unknown> = {
      JSON, Object, String, Number, Math, localStorage: { getItem: () => null, setItem: () => undefined },
      summaryEl: { addEventListener: (_type: string, hear: typeof tap) => { tap = hear; }, querySelector: element },
      detailsEl: { querySelector: (query: string) => query === "#cart-phone" ? null : element() },
      ITEMS: [{}], SEGMENTS: [{ id: "dine_in" }], mode: 0, details: { name: "", address: "", building: "", tableNumber: "" }, GUEST_KEY: "guest",
      missingDetails: () => [], SitePagerRequest: { endpoint: () => "/api/pager/made-up" }, SITE_RAW: {}, AT_TABLE: true,
      orderBody: () => ({ sig: "s", body: { idempotencyKey: "k" } }), orderAmounts: () => ({ deals: [], totalMinor: 100 }),
      fetch: () => { heard.push("order sent"); return new Promise(() => undefined); },
      ...(sound ? { SitePaperSound: (...args: unknown[]) => { heard.push(`sound(${args.length})`); } } : {}),
    };
    context.window = context;
    createContext(context);
    runInContext(`let agreed, lost, waiting = false, nextKey;\n${slice("    summaryEl.addEventListener('click', async e => {", "    // Vaporize on remove")}`, context);
    const button = { disabled: false };
    void tap({ target: { closest: (query: string) => query === ".cart-confirm" ? button : null } });
    return heard;   // read at once: only what the listener did inside the tap itself
  };

  it("lets the page's sound in inside the Confirm tap, before the order is sent or anything is awaited", () => {
    expect(confirm(true)).toEqual(["sound(0)", "order sent"]);
    expect(confirm(false)).toEqual(["order sent"]);   // paper-sound.js late or lost: the order goes as before
  });

  it("never holds an order back: a plain slip opens in its place, with the same button for WhatsApp and staff phones", () => {
    expect(cart).toContain("(window.SiteReceipt || plainSlip)(o);");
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

  it("sends nothing when the pickup time passes during the WhatsApp countdown and no one taps", () => {
    const from = receipt.indexOf("    if (viaWA) {\n      const count"), tick = receipt.slice(from, receipt.indexOf("    return {", from));
    const countdown = (passesAfter: number) => {
      const heard: string[] = [];
      let second = 0, every: (() => void) | null = null;
      const stop = () => { every = null; };
      const o = { seconds: 5, go: () => heard.push("WhatsApp"), gone: () => { if (second < passesAfter) return false; stop(); heard.push("closed"); return true; } };
      // as phone.js: the order goes to staff phones as the count shows 1
      const count = { setAttribute: (_: string, value: unknown) => { if (String(value) === "1") heard.push("sent to staff"); } };
      runInContext(tick, createContext({ viaWA: true, o, q: () => count, calm: { matches: true }, COUNT_FROM: 0, stop,
        setTimeout: (run: () => void) => run(), setInterval: (run: () => void) => { every = run; } }));
      while (every && second < 10) { second += 1; (every as () => void)(); }
      return heard;
    };
    expect(countdown(2)).toEqual(["closed"]);
    expect(countdown(Infinity)).toEqual(["sent to staff", "WhatsApp"]);
  });

  it("moves only transform and opacity", () => {
    const film = receipt.slice(receipt.indexOf("// ---- the film"), receipt.indexOf("window.SiteReceipt = "));
    const moved = [...film.matchAll(/[{,]\s*([a-zA-Z]+):/g)].map((match) => match[1]);
    expect(film).toContain("play(q('.cf-paper')");
    for (const name of ["top", "left", "width", "height", "filter", "clipPath", "backgroundColor", "color", "boxShadow"]) expect(moved).not.toContain(name);
  });

  it("draws its paper and stamp only for a guest who starts on the order, a few ms at a time, and nothing in the tap itself", () => {
    expect(cart).toContain("for (const el of [detailsEl, summaryEl]) el.addEventListener('pointerdown', () => { askPaper(); window.SiteReceipt?.ahead(); });");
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

describe("how the receipt leaves", () => {
  // receipt.js's own lines for closing, with the receipt, the page and receipt-away.js stood in
  const closing = (away: unknown, calm = false) => {
    const done: string[] = [];
    const context: Record<string, unknown> = {
      calm: { matches: calm }, stop: () => undefined, over: () => undefined, beside: { disconnect: () => undefined }, key: null, back: null,
      document: { removeEventListener: () => undefined },
      host: { querySelectorAll: () => [], remove: () => done.push("removed") },
      ...(away ? { SiteReceiptAway: away } : {}),
    };
    context.window = context;
    createContext(context);
    const lines = receipt.slice(receipt.indexOf("    const away = () =>"), receipt.indexOf("\n", receipt.indexOf("    const away = () =>")));
    const close = receipt.slice(receipt.indexOf("    const close = () => {"), receipt.indexOf("    // \"Your order is ready\" (order-ready.js) can come over"));
    runInContext(`let closed = false, leaving;\n${lines}\n${close}\nclose(); close();`, context);
    return done;
  };

  it("goes at once when receipt-away.js is late or lost, cannot do it or breaks, and under reduced motion", () => {
    expect(closing(null)).toEqual(["removed"]);
    expect(closing(() => ({ go: () => false }))).toEqual(["removed"]);
    expect(closing(() => ({ go: () => { throw new Error("no canvas"); } }))).toEqual(["removed"]);
    let asked = 0;
    expect(closing(() => { asked++; return { go: () => true }; }, true)).toEqual(["removed"]);
    expect(asked).toBe(0);
  });

  it("is left to receipt-away.js once, when that file takes it", () => {
    let thrown = 0;
    expect(closing(() => ({ go: () => { thrown++; return true; } }))).toEqual([]);
    expect(thrown).toBe(1);
  });

  // receipt-away.js on a stood-in receipt with a running countdown and a WhatsApp link
  const thrown = ({ ball = true, sound = true } = {}) => {
    const heard: string[] = [], timers: Array<{ run: () => void; ms: number }> = [], attributes = new Map([["role", "dialog"], ["aria-modal", "true"], ["aria-label", "Order receipt"], ["tabindex", "-1"]]);
    const count = new Set(["data-cf-count"]), canvas = { width: 100 };
    const node = (tag: string, className = "") => ({
      tag, className, childNodes: [] as unknown[], style: {} as Record<string, string>, textContent: "Sent", offsetWidth: 300, offsetHeight: 400, offsetLeft: 0, offsetTop: 0, offsetParent: null,
      clientHeight: 640, gone: false, setAttribute: () => undefined, append(...kids: unknown[]) { this.childNodes.push(...kids); }, animate: () => undefined, remove() { this.gone = true; },
    });
    const actions = [node("a", "cf-done"), node("button", "cf-ghost")], paper = node("article");
    let layer: ReturnType<typeof node> | undefined, end = () => undefined as void;
    const host = Object.assign(node("div", "cf-overlay"), {
      isConnected: true, scrollTop: 0,
      querySelector: (query: string) => query === "[data-cf-count]" ? (count.size ? { removeAttribute: (name: string) => count.delete(name) } : null) : query === ".cf-paper" ? paper : node("p"),
      querySelectorAll: (query: string) => query === "canvas" ? [canvas] : actions.map((action, i) => Object.assign(action, { replaceWith: (next: ReturnType<typeof node>) => { actions[i] = next; } })),
      setAttribute: (name: string, value: string) => attributes.set(name, value), removeAttribute: (name: string) => attributes.delete(name), after: (next: ReturnType<typeof node>) => { layer = next; },
    });
    const context: Record<string, unknown> = {
      Math, Object, performance: { now: () => 100 }, getComputedStyle: () => ({}), document: { createElement: node }, setTimeout: (run: () => void, ms = 0) => timers.push({ run, ms }), clearTimeout: () => undefined,
      ...(ball ? { SiteBall: () => ({ ahead: (_as: string, done: () => void) => done(), drop: () => heard.push("drop"), crumple: (_over: unknown, _at: unknown, _then: unknown, last: () => void) => { end = last; heard.push("thrown"); } }) } : {}),
      ...(sound ? { SitePaperSound: (name: string) => () => heard.push(name) } : {}),
    };
    context.window = context;
    createContext(context);
    runInContext(read("receipt-away.js"), context);
    const away = (context.SiteReceiptAway as (of: unknown) => { ready: () => void; go: () => boolean })(host);
    return { away, host, stage: () => context.SiteStage, attributes, count, canvas, actions: () => actions, layer: () => layer, heard, timers, end: () => end() };
  };

  it("takes the dialog, the countdown and the WhatsApp link off the page at the tap, and the rest once the bin has left", () => {
    const t = thrown();
    t.away.ready();
    expect(t.away.go()).toBe(true);
    expect(t.heard).toEqual(["thrown"]);
    expect(t.host.className).toBe("cf-overlay-off");
    expect(t.host.style.pointerEvents).toBe("none");
    expect([...t.attributes]).toEqual([["aria-hidden", "true"]]);
    expect(t.count.size).toBe(0);
    expect(t.actions().map((action) => [action.tag, action.className])).toEqual([["div", "cf-done"], ["div", "cf-ghost"]]);
    expect(t.host.gone).toBe(false);
    // the stage is taken until the bin has left, so no other film starts under it
    expect(t.stage()).toBe(7100);
    t.end();
    expect([t.host.gone, t.layer()?.gone, t.canvas.width, t.stage()]).toEqual([true, true, 0, 0]);
  });

  it("clears the page after 7 s even if the film never ends", () => {
    const t = thrown();
    t.away.ready();
    t.away.go();
    t.timers.find((timer) => timer.ms === 7000)!.run();
    expect([t.host.gone, t.layer()?.gone]).toEqual([true, true]);
  });

  it("leaves the receipt alone without crumple.js, and goes silently without paper-sound.js", () => {
    const none = thrown({ ball: false });
    expect(none.away.go()).toBe(false);
    expect([none.host.className, none.count.size, none.layer()]).toEqual(["cf-overlay", 1, undefined]);
    const silent = thrown({ sound: false });
    expect(silent.away.go()).toBe(true);   // closed before the ball was ready: the path that asks for the sound itself
    expect(silent.host.className).toBe("cf-overlay-off");
  });
});
