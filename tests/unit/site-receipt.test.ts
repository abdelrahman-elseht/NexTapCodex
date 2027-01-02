import { readFileSync } from "node:fs";
import { createContext, runInContext, runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

// The order receipt: cart.js works out what is on it and receipt.js draws it. No test here lays out or draws anything: how it looks
// and how fast it is on a weak phone is for a browser (docs/known-issues/customer-site.md, "The order receipt: rules to keep").
const site = new URL("../../workers/phase1-foundation/public/profile-assets/site/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, site), "utf8");
const cart = read("cart.js"), receipt = read("receipt.js"), sheet = read("site.css");
const slice = (from: string, to: string) => cart.slice(cart.indexOf(from), cart.indexOf(to, cart.indexOf(from)));

// The Confirm listener of cart.js on a made-up table order, its request never answered unless `fetch` says otherwise. The receipt it
// opens is the real plain slip on a stood-in element: what is written to it, and what staff's confirm then does, is what is read.
const tapConfirm = (parts: Record<string, unknown> = {}, heard: string[] = []) => {
  const sentOrders: unknown[][] = [], timers: Array<[() => void, number]> = [];
  const stamp = { textContent: "", nextSibling: { textContent: "" } }, attributes: Record<string, unknown> = {};
  const slip = { style: {} as Record<string, string>, innerHTML: "", removed: false, confirm: undefined as undefined | (() => void),
    setAttribute: (name: string, value: unknown) => { attributes[name] = String(value); }, addEventListener: () => undefined, focus: () => undefined,
    querySelector: () => stamp, remove() { slip.removed = true; } };
  let tap: (event: unknown) => Promise<void> = async () => undefined;
  const element = () => ({ hidden: false, textContent: "", value: "7", removeAttribute: () => undefined, setAttribute: () => undefined });
  const context: Record<string, unknown> = {
    JSON, Object, String, Number, Math, crypto, localStorage: { getItem: () => null, setItem: () => undefined }, setTimeout: (run: () => void, ms: number) => timers.push([run, ms]),
    summaryEl: { addEventListener: (_type: string, hear: typeof tap) => { tap = hear; }, querySelector: element },
    detailsEl: { querySelector: (query: string) => query === "#cart-phone" ? null : element() },
    ITEMS: [{ options: [] }], SEGMENTS: [{ id: "dine_in" }, { id: "delivery" }], mode: 0, details: { name: "", address: "", building: "", tableNumber: "" }, GUEST_KEY: "guest",
    missingDetails: () => [], inApp: () => false, timeText: () => "", slotEl: { classList: { remove: () => undefined } }, say: () => undefined, SitePagerRequest: { endpoint: () => "/api/pager/made-up" }, SITE_RAW: {}, AT_TABLE: true,
    orderBody: () => ({ sig: "s", body: { idempotencyKey: "k" } }), orderAmounts: () => ({ deals: [], totalMinor: 100 }),
    SiteCopy: { t: (text: string) => text }, fetch: () => { heard.push("order sent"); return new Promise(() => undefined); },
    document: { createElement: () => slip }, esc: String, app: { append: () => undefined }, keepSentOrder: (...args: unknown[]) => { sentOrders.push(args); },
    ...parts,
  };
  context.window = context;
  createContext(context);
  runInContext(`let agreed, lost, waiting = false, nextKey, codeBody, receipt = null;\n${slice("    const plainSlip", "    let receipt = null;")}
    const showConfirmReceipt = pagerSent => { if (!window.problem) receipt = plainSlip({ app, state: pagerSent ? 'sent' : 'notSent', stamps: { sent: 'Sent', notSent: 'Not sent', confirmed: 'Confirmed' }, note: 'Show this to your waiter' }); };
    ${slice("    summaryEl.addEventListener('click', async e => {", "    itemsEl.addEventListener('click', e => {")}`, context);
  const button = { disabled: false };
  const done = tap({ target: { closest: (query: string) => query === ".cart-confirm" ? button : null } });
  // sent-order.js's own line for a confirmed order, on a page where the slip is found by the id it was given
  const staffConfirm = (orderId: string) => {
    const line = read("sent-order.js").match(/if \(reply\.state === 'confirmed'\) document\.getElementById\(c\.id\).*;/)![0];
    runInNewContext(line, { c: { id: orderId }, reply: { state: "confirmed" }, document: { getElementById: (id: string) => attributes.id === id ? slip : null } });
  };
  return { context, done, heard, slip, stamp, attributes, sentOrders, timers, staffConfirm };
};

// Staff's confirm finds the open receipt by its order's id: a send that failed has one too, the id its order code carries.
describe("the id the receipt takes from the Confirm tap", () => {
  const answer = (status: number, reply: unknown) => ({ fetch: async () => ({ status, json: async () => reply }) });
  const offline = { fetch: async () => { throw new TypeError("offline"); } };

  it("is the order's own after a send that failed, so staff's confirm of the scanned order stamps it and closes it", async () => {
    const t = tapConfirm(offline);
    await t.done;
    expect(t.slip.innerHTML).toContain('<b class="cf-stamp" role="status">Not sent</b>Show this to your waiter<b class="cf-total">');
    expect(t.attributes.id).toBe("k");
    // kept as not sent
    expect(t.sentOrders).toEqual([[undefined, { idempotencyKey: "k", expectTotalMinor: 100 }, undefined, undefined]]);
    t.stamp.textContent = "Not sent"; t.stamp.nextSibling.textContent = "Show this to your waiter";
    t.staffConfirm("another order");
    expect(t.stamp.textContent).toBe("Not sent");
    t.staffConfirm("k");
    expect([t.stamp.textContent, t.stamp.nextSibling.textContent]).toEqual(["Confirmed", ""]);
    expect(t.timers.map(([, ms]) => ms)).toEqual([2000]);
    t.timers[0]![0]();
    expect(t.slip.removed).toBe(true);
  });

  it("is the server's for a sent order, and the order's own when the answer is cut short, refused, or there is no pager", async () => {
    for (const [parts, id] of [
      [answer(202, { orderId: "server" }), "server"], [answer(202, {}), "k"], [answer(503, {}), "k"], [{ SitePagerRequest: { endpoint: () => null } }, "k"],
    ] as const) {
      const t = tapConfirm(parts);
      await t.done;
      expect(t.attributes.id).toBe(id);
    }
  });

  it("is not set when there is no order: no staff or waiter page, an error before the order is built, delivery, or no receipt", async () => {
    for (const parts of [
      { AT_TABLE: false, SitePagerRequest: { endpoint: () => null } }, { orderBody: () => { throw new Error("no body"); } }, { mode: 1 },
    ]) {
      const t = tapConfirm(parts);
      await t.done;
      expect(t.slip.innerHTML).toContain("cf-stamp");   // the receipt still opened
      expect(t.attributes).not.toHaveProperty("id");
    }
    // a line that left the catalog opens no receipt at all
    const none = tapConfirm({ ...offline, problem: true });
    await expect(none.done).resolves.toBeUndefined();
  });
});

// The order route's answers about ordering times (domain/order-closed.ts) on the table sender.
describe("a table order and a type that is closed or stopped", () => {
  const closed = { error: "order_limit", closed: 1, reason: "hours", opensAt: 1, message: "Table orders open at 9:00 AM. Your cart is kept." };
  const tap = async (status: number, reply: unknown) => {
    const said: string[] = [], asked: unknown[] = [], checks: unknown[] = [];
    const pager = createContext({ crypto, document: { documentElement: { lang: "ar" } } });
    runInContext(read("pager-request.js"), pager);
    const t = tapConfirm({ say: (text: string) => said.push(text), SiteCopy: { t: (text: string) => text }, SiteMenuCheck: (soon?: unknown) => checks.push(soon),
      SitePagerRequest: (pager as unknown as { SitePagerRequest: object }).SitePagerRequest, SITE_RAW: { publicPageSlug: "cafe" },
      fetch: async (url: string) => { asked.push(url); return { status, json: async () => reply }; } });
    await t.done;
    return { ...t, said, asked, checks, lost: () => runInContext("JSON.stringify(lost)", t.context) as string };
  };

  it("says why under Confirm, opens no receipt, keeps the cart, forgets the order's id and reads the stops again", async () => {
    const t = await tap(429, closed);
    expect(t.asked).toEqual(["/api/pager/cafe?t=1&l=ar"]);
    expect(t.said).toEqual(["", closed.message]);
    expect([t.slip.innerHTML, t.sentOrders, t.checks, t.lost()]).toEqual(["", [], [undefined], "{}"]);
  });

  it("forgets the id when nothing in the cart can be ordered, and reads nothing more", async () => {
    const t = await tap(429, { error: "not_orderable", message: "Not sent. Latte is not available now. Remove it from your order." });
    expect([t.said[1], t.checks, t.lost(), t.asked.length]).toEqual(["Not sent. Latte is not available now. Remove it from your order.", [], "{}", 1]);
  });

  it("keeps the id after the network's shared limit, and takes an order the book already has as sent", async () => {
    const limited = await tap(429, { error: "order_limit", message: "You just sent an order. You can send another in {n} min.", n: 2 });
    expect([limited.checks, limited.lost()]).toEqual([[], '{"sig":"s","key":"k"}']);
    const already = await tap(202, { accepted: true, orderId: "o1", already: true });
    expect([already.attributes.id, already.sentOrders.map(([id]) => id), already.checks]).toEqual(["o1", ["o1"], []]);
  });
});

describe("the receipt's file", () => {
  // cart.js's own lines on a page whose script elements are only recorded
  const page = (map = "{}") => {
    const added: Array<{ src: string; async: boolean; onerror: () => void }> = [];
    const taps: Record<string, Array<() => void>> = { cartPage: [], detailsEl: [], summaryEl: [] };
    const context: Record<string, unknown> = {
      JSON, Object, ITEMS: [], cartHost: null, askGrain: null, document: { getElementById: () => ({ textContent: map }), createElement: () => ({}), body: { appendChild: (script: (typeof added)[number]) => { added.push(script); return script; } } },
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

  const confirm = (sound: boolean) => {
    const heard: string[] = [];
    tapConfirm(sound ? { SitePaperSound: (...args: unknown[]) => { heard.push(`sound(${args.length})`); } } : {}, heard);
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
    expect(slip.replace(/host\.confirm = .*\n/, "")).not.toContain("setTimeout");   // no countdown of its own
  });
});

describe("a receipt that opens before its paper is drawn", () => {
  // the whole of receipt.js on a stood-in page: timers and idle moments run only when the test says so
  const page = (asked: string[] = []) => {
    const timers: Array<() => void> = [], idle: Array<() => void> = [];
    const drain = (queue: Array<() => void>) => { let n = 0; while (queue.length && n++ < 500) queue.shift()!(); };
    const brush: object = new Proxy({} as Record<string, unknown>, {
      get: (kept, name: string) => kept[name] ?? (name === "createImageData" ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) })
        : name === "measureText" ? () => ({ width: 1 }) : () => brush),
    });
    const element = () => {
      const found = new Map<string, ReturnType<typeof element>>(), grains: Array<ReturnType<typeof element>> = [];
      const el: Record<string, unknown> & { width: number; style: Record<string, string> } = {
        width: 300, height: 150, style: {}, offsetWidth: 342, offsetHeight: 40, scrollHeight: 300, getContext: () => brush,
        setAttribute: () => undefined, removeAttribute: () => undefined, addEventListener: () => undefined, append: () => undefined,
        insertAdjacentHTML: () => undefined, focus: () => undefined, remove: () => undefined, animate: () => undefined,
        querySelector: (query: string) => found.get(query) ?? found.set(query, element()).get(query),
        querySelectorAll: (query: string) => {
          if (query === ".cf-grain" && !grains.length) grains.push(element(), element());
          return query === ".cf-grain" ? grains : query === "canvas" ? grains : [];
        },
      };
      return el;
    };
    const context: Record<string, unknown> = {
      Math, Object, Array, Float32Array, performance: { now: () => 0 }, matchMedia: () => ({ matches: true }), devicePixelRatio: 2,
      getComputedStyle: () => ({ direction: "ltr", getPropertyValue: () => "" }), MutationObserver: class { observe() {} disconnect() {} },
      setTimeout: (run: () => void) => timers.push(run), clearTimeout: () => undefined, clearInterval: () => undefined,
      requestAnimationFrame: (run: () => void) => timers.push(run), requestIdleCallback: (run: () => void) => idle.push(run),
      SiteEscape: { html: String },
      document: {
        createElement: element, head: element(), body: element(), documentElement: {}, addEventListener: () => undefined, removeEventListener: () => undefined,
        querySelector: (query: string) => asked.find((found) => query === found) ?? null, querySelectorAll: () => [],
      },
    };
    context.window = context;
    context.self = context;
    createContext(context);
    runInContext(receipt, context);
    const open = () => {
      const app = element();
      let host: ReturnType<typeof element> | undefined;
      app.append = (el: ReturnType<typeof element>) => { host = el; };
      const made = (context.SiteReceipt as (o: unknown) => { close: () => void })({ app, state: "sent", stamps: { sent: "Sent" }, label: "Receipt", shop: "Cafe", items: [], guest: [], sums: [] });
      const grains = (host!.querySelectorAll as (query: string) => Array<ReturnType<typeof element>>)(".cf-grain");
      return { ...made, widths: () => grains.map((grain) => grain.width), heights: () => grains.map((grain) => grain.style.height) };
    };
    return { open, idle, later: () => drain(timers), draw: () => drain(idle) };
  };

  it("gets its folds as soon as the sheet is done, on the sizes it already has", () => {
    const p = page(), shown = p.open();
    p.later();
    expect(shown.widths()).toEqual([300, 300]);   // plain paper so far
    const heights = shown.heights();
    p.draw();
    p.later();
    expect(shown.widths()).toEqual([513, 513]);
    expect(shown.heights()).toEqual(heights);
  });

  it("is left alone when it has been closed by then", () => {
    const p = page(), shown = p.open();
    p.later();
    shown.close();
    p.draw();
    p.later();
    expect(shown.widths()).toEqual([0, 0]);
  });

  it("is drawn for as the file arrives when the details or summary were touched first, and not otherwise", () => {
    const touched = "script[src*=receipt-away]";
    expect(page().idle).toHaveLength(0);
    expect(page([touched]).idle).toHaveLength(1);
    expect(page([touched, ".cf-overlay"]).idle).toHaveLength(0);   // a plain slip is open: its look stays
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

  // Spare height on a tall screen goes above the banner. An auto margin under .cf-window centred a short receipt, and the
  // paper then came out of nothing, far above the printer.
  it("rests the paper on the printer, whatever the order's length", () => {
    const rule = (name: string) => new RegExp(`\\n\\.${name}\\{([^}]*)\\}`).exec(receipt)![1];
    expect(rule("cf-banner")).toContain("margin:auto 0 0");
    expect(rule("cf-window")).not.toMatch(/(?:^|;)margin/);
  });

  // The opening between the two buttons is painted --night, so the dark behind the dock must be that colour: anything lighter
  // there shows the opening as a patch.
  it("shows the cart dimmed behind it, unblurred, with night behind the buttons", () => {
    const overlay = /\n\.cf-overlay,\.cf-overlay-off\{([^}]*)\}/.exec(receipt)![1];
    expect(overlay).toMatch(/background:radial-gradient\([^;]*var\(--night\) 60%,#0000\),color-mix\(in srgb,var\(--tone\) 86%,#0000\)/);
    expect(receipt).toContain("fill:var(--night)");
    expect(receipt).not.toContain("backdrop-filter");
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
  const closing = (away: unknown, calm = false, o: Record<string, unknown> = {}) => {
    const done: string[] = [];
    const context: Record<string, unknown> = {
      o, esc: String, calm: { matches: calm }, stop: () => undefined, over: () => undefined, beside: { disconnect: () => undefined }, key: null, back: null,
      document: { removeEventListener: () => undefined, querySelector: () => ({ insertAdjacentHTML: (_at: string, html: string) => done.push(html), querySelector: () => ({}) }) },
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

  it("leaves a card for the waiter's code on the cart page when the order was not sent, and only then", () => {
    const said = { note: "No internet. Order not sent", aside: "Show the code to your waiter.", code: "Show code to waiter" };
    const [, card, ...more] = closing(null, false, { ...said, unsent: ["x", "y"] });
    for (const words of Object.values(said)) expect(card).toContain(words);
    expect(card).toContain('id="cart-unsent"');
    expect(more).toEqual([]);
    expect(closing(null, false, said)).toEqual(["removed"]);
    // staff confirmed it while the receipt was open: nothing is left to show
    expect(receipt).toContain("host.confirm = () => { host.confirm = o.unsent = null;");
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

// Staff confirm the order while its receipt is still open (owner): the stamp says so and the receipt closes by itself.
describe("staff's confirm on an open receipt", () => {
  // receipt.js's own lines for closing and for the confirm, on a stood-in receipt whose timers run only when the test says so
  const open = ({ calm = false, seal = true, film = false } = {}) => {
    const done: string[] = [], timers: Array<{ run: (arg: unknown) => void; ms: number; arg: unknown }> = [];
    const state = { dialog: false, hidden: false };
    const parts: Record<string, { textContent: string; scrollTop: number }> = {};
    const context: Record<string, unknown> = {
      calm: { matches: calm }, seal, stop: () => undefined, beside: { disconnect: () => undefined }, key: null, back: { focus: () => done.push("focus back") },
      o: { stamps: { confirmed: "Confirmed" } }, q: (query: string) => parts[query] ??= { textContent: "Sent", scrollTop: 40 },
      host: { querySelectorAll: () => [], remove: () => done.push("closed") },
      document: { removeEventListener: () => undefined, get hidden() { return state.hidden; }, querySelector: (query: string) => query === "dialog[open]" && state.dialog ? {} : null },
      setTimeout: (run: (arg: unknown) => void, ms = 0, arg?: unknown) => timers.push({ run, ms, arg }),
      player: () => ({ play: () => undefined, playing: ["the stamp"] }), press: (_host: unknown, _q: unknown, _play: unknown, _hit: number, landed: () => void) => { done.push("stamp down"); context.land = landed; },
      inkIn: (word: string) => done.push(`ink ${word}`),
    };
    context.window = context;
    createContext(context);
    const away = receipt.slice(receipt.indexOf("    const away = () =>"), receipt.indexOf("\n", receipt.indexOf("    const away = () =>")));
    const close = receipt.slice(receipt.indexOf("    const close = () => {"), receipt.indexOf("    // \"Your order is ready\" (order-ready.js) can come over"));
    const confirm = receipt.slice(receipt.indexOf("    // Staff confirmed this order"), receipt.indexOf("    host.focus({ preventScroll: true });\n    if (viaWA)"));
    runInContext(`let closed = false, leaving, playing = ${film ? "['the print film']" : "[]"}, landing = 0;
      const landed = () => { landing && landing(); landing = 0; }, over = () => { playing = []; landed(); }, run = list => { playing = list; };
      ${away}\n${close}\n${confirm}; Object.assign(globalThis, { close, finish: over });`, context);
    const host = context.host as { confirm: (() => void) | null };
    /** Runs the next waiting timer and says how long it waited. */
    const next = () => { const timer = timers.shift()!; timer.run(timer.arg); return timer.ms; };
    return { done, timers, state, next, confirm: () => host.confirm?.(), close: context.close as () => void, finish: context.finish as () => void, land: () => (context.land as () => void)(),
      word: (query: string) => parts[query]?.textContent };
  };

  it("brings the stamp down with the word, in the stamp and above the paper, and closes by itself as Done does", () => {
    const r = open();
    r.confirm();
    expect([r.word(".cf-stamp"), r.word(".cf-banner"), r.done]).toEqual(["Confirmed", "Confirmed", ["stamp down"]]);
    r.land();
    r.finish();   // the stamp has lifted away
    expect(r.done).toEqual(["stamp down", "ink confirmed"]);
    // about 1.2 s after the ink lands, at 920 ms of the film
    expect(r.next()).toBe(2100);
    expect(r.done).toEqual(["stamp down", "ink confirmed", "closed", "focus back"]);
    r.confirm();   // said once
    expect(r.timers).toEqual([]);
  });

  it("waits for the print film, a window on top and a hidden page, and again before it closes", () => {
    const r = open({ film: true });
    r.state.dialog = true;
    r.confirm();
    expect([r.done, r.next()]).toEqual([[], 200]);
    r.finish();   // the film is over, the order code window is still open
    r.next();
    expect([r.done, r.word(".cf-stamp")]).toEqual([[], undefined]);
    r.state.dialog = false; r.state.hidden = true;
    r.next();
    expect(r.done).toEqual([]);
    r.state.hidden = false;
    r.next();
    expect(r.done).toEqual(["stamp down"]);
    r.land(); r.finish();
    r.state.dialog = true;   // the guest opened the order code as the stamp came down
    expect(r.next()).toBe(2100);
    r.next();
    expect(r.done).not.toContain("closed");
    r.state.dialog = false;
    r.next();
    expect(r.done.slice(-2)).toEqual(["closed", "focus back"]);
  });

  it("closes once, at once, when the guest taps Done during the stamp", () => {
    const r = open();
    r.confirm();
    r.close();
    expect(r.done).toEqual(["stamp down", "ink confirmed", "closed", "focus back"]);
    r.next();
    expect([r.done.filter((what) => what === "closed"), r.timers]).toEqual([["closed"], []]);
  });

  it("changes the word and closes without a film under reduced motion, or before the stamp is made", () => {
    for (const r of [open({ calm: true }), open({ seal: false })]) {
      r.confirm();
      expect([r.word(".cf-stamp"), r.done]).toEqual(["Confirmed", ["ink confirmed"]]);
      expect(r.next()).toBe(2100);
      expect(r.done).toContain("closed");
    }
  });

  it("does nothing to a receipt that was closed before it came", () => {
    const r = open();
    r.close();
    r.confirm();
    expect([r.done, r.timers]).toEqual([["closed", "focus back"], []]);
  });

  it("reaches the plain slip too: the word changes and it closes by itself", () => {
    const line = / {6}host\.confirm = .*\n/.exec(slice("    const plainSlip", "    let receipt = null;"))![0];
    const heard: unknown[] = [], stamp = { textContent: "Sent", nextSibling: { textContent: "Show this to your waiter" } };
    const host = { querySelector: () => stamp } as { querySelector: () => typeof stamp; confirm?: () => void };
    runInContext(`${line}; host.confirm();`, createContext({ host, o: { stamps: { confirmed: "Confirmed" } }, close: () => heard.push("closed"),
      setTimeout: (run: () => void, ms: number) => { heard.push(ms); run(); } }));
    expect([stamp.textContent, stamp.nextSibling.textContent, heard]).toEqual(["Confirmed", "", [2000, "closed"]]);
  });
});
