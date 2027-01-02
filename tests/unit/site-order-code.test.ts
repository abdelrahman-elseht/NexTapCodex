import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";

// The waiter's order code (group-cart.js SiteWaiterCode) is drawn once per order and kept: opening it again, from the
// receipt or the waiting order's card, puts the same drawing back without playing its animation again.
const script = readFileSync(new URL("../../workers/phase1-foundation/public/profile-assets/site/group-cart.js", import.meta.url), "utf8");

function page(deflate = false, kept?: unknown) {
  let styles = 0;
  const mounts: { value: string; ratio: number }[] = [];
  const plays: string[] = [];
  const stills: { value: string; ratio: number }[] = [];   // the sharp copies that take the flight's place
  const placed: unknown[] = [];
  const element = (): Record<string, unknown> => ({
    style: {}, append: () => undefined, addEventListener: () => undefined, set innerHTML(_html: string) { /* the window's text */ },
    querySelector: (selector: string) => (selector === "[data-gc-slot]" ? { replaceWith: (holder: unknown) => placed.push(holder) } : null),
  });
  const dialog = { ...element(), open: false, showModal() { dialog.open = true; } };
  const context = createContext({
    document: {
      documentElement: { lang: "en", style: { getPropertyValue: () => "" } },
      head: { append: () => { styles += 1; } },
      body: { append: () => undefined },
      createElement: (tag: string) => (tag === "dialog" ? dialog : element()),
      getElementById: () => null,
    },
    addEventListener: () => undefined,
    __nextapSiteData: { catalog: { pageId: "page-1" } },
    // the orders this phone has sent (cart.js keepSentOrder)
    localStorage: { getItem: (key: string) => (key.startsWith("nextap:sent:") && kept !== undefined ? JSON.stringify(kept) : null), setItem: () => undefined },
    SiteEscape: { html: (value: string) => value },
    SiteCopy: { t: (text: string) => text },
    SiteCartOrder: {},
    devicePixelRatio: 3,
    innerWidth: 390,
    requestIdleCallback: (run: () => void) => run(),
    requestAnimationFrame: (run: () => void) => run(),
    GoldQrSwarm: {
      mountGoldQrSwarm: (_canvas: unknown, options: { value: string; dpr: number; shown: boolean }) => {
        (options.shown ? stills : mounts).push({ value: options.value, ratio: options.dpr });
        return { paintAt: () => undefined, update: ({ shown }: { shown: boolean }) => { if (shown) plays.push(options.value); } };
      },
    },
    TextEncoder, TextDecoder, btoa, atob, JSON, Promise, Math, Object, Map,
    ...(deflate ? { CompressionStream, Response, Blob, Uint8Array } : {}),
  });
  (context as { window?: unknown }).window = context;
  runInContext(script, context);
  const code = (context as unknown as { SiteWaiterCode: (body: unknown, ready?: string) => void }).SiteWaiterCode;
  // the window's text: the dialog copies the element's parts, so its innerHTML is a plain value
  return { code, mounts, stills, plays, placed, html: () => (dialog as { innerHTML?: string }).innerHTML ?? "", styles: () => styles, opened: () => dialog.open, ratio: () => (context as { devicePixelRatio: number }).devicePixelRatio };
}
const settle = () => new Promise(resolve => setTimeout(resolve, 20));
const body = (item: string) => ({ idempotencyKey: "00000000-0000-4000-8000-000000000001", tableNumber: "4", items: [{ name: item, quantity: 1 }] });

describe("order code: drawn ahead and kept", () => {
  it("draws ahead once, then every opening shows that drawing and plays its animation only the first time", async () => {
    const view = page();
    view.code(body("Latte"), "ready");
    view.code(body("Latte"), "ready");
    await settle();
    expect(view.mounts).toHaveLength(1);
    expect(view.plays).toHaveLength(0);   // drawn hidden, not played
    expect(view.stills).toHaveLength(1);   // the sharp copy is ready before the tap too
    // the window and its style are built ahead too, so the tap adds no style to the page; it is not opened
    expect(view.styles()).toBe(1);
    expect(view.opened()).toBe(false);

    view.code(body("Latte"));
    await settle();
    view.code(body("Latte"));
    await settle();
    expect(view.mounts).toHaveLength(1);
    expect(view.plays).toHaveLength(1);
    expect(view.placed[0]).toBe(view.placed[1]);
  });

  it("draws a new code only when the order changes, plays it at 1x (a still at up to 2x replaces it once it settles), and leaves the screen's ratio as it was", async () => {
    const view = page();
    view.code(body("Latte"));
    await settle();
    view.code(body("Tea"));
    await settle();
    expect(view.mounts).toHaveLength(2);
    expect(view.mounts.every(m => m.ratio === 1)).toBe(true);
    expect(view.stills.map(m => m.ratio)).toEqual([2, 2]);
    expect(view.ratio()).toBe(3);
  });

  it("packs the order in the QR's alphanumeric letters (NXO2), and the staff app reads it back", async () => {
    const view = page(true);
    const order = { idempotencyKey: "6f1c2b3a-1d2e-4f5a-8b9c-0d1e2f3a4b5c", tableNumber: "1", customerName: "Sara", phone: "01012345678",
      items: [{ name: "Honey oat latte", quantity: 1, options: ["Size: Small", "Milk: Full cream", "Temperature: Hot"] }] };
    view.code(order, "ready");
    await settle();
    const value = view.mounts[0]!.value;
    expect(value).toMatch(/^NXO2:[0-9A-Z $%*+\-./:]+$/);
    // a one-latte order: about 220 letters, a 65-module code at the swarm's level H (it was 202 bytes, 77 modules)
    expect(value.length).toBeLessThan(240);
    const { readOrderCode } = await import("../../apps/owner/screens/counter/order-code-scan");
    expect(await readOrderCode(value)).toEqual({ orderId: order.idempotencyKey, tableNumber: "1", customerName: "Sara", phone: "01012345678", items: order.items, orderedAt: expect.any(Number) });
    // a loyalty gift the guest uses goes with it, for the server to check
    view.code({ ...order, gift: "G".repeat(44), own: [1] }, "ready");
    await settle();
    expect(await readOrderCode(view.mounts[1]!.value)).toMatchObject({ orderId: order.idempotencyKey, gift: "G".repeat(44), own: [1] });
    // friends' gifts too: five friends, three gifts, ten lines with choices still fit in a code (900 letters)
    const friendGifts = ["a", "b"].map((seed, at) => ({ code: createHash("sha256").update(seed).digest("base64url") + "Q", own: Array.from({ length: 10 }, (_, line) => (line % 5 === at + 1 ? 1 : 0)) }));
    const own = Array.from({ length: 10 }, (_, line) => (line % 5 ? 0 : 1)), ten = Array.from({ length: 10 }, (_, line) => ({ name: ["Honey oat latte", "Chicken fatta", "Mint lemonade", "Molten cake", "Cheese croissant"][line % 5]! + (line > 4 ? " large" : ""), quantity: 1 + line % 2, options: ["Size: Small", "Milk: Full cream"] }));
    const shared = { ...order, items: ten, gift: createHash("sha256").update("c").digest("base64url") + "Q", own, friendGifts };
    view.code(shared, "ready");
    await settle();
    expect(view.mounts[2]!.value.length).toBeLessThan(900);
    expect(await readOrderCode(view.mounts[2]!.value)).toMatchObject({ gift: shared.gift, own, friendGifts });
    // one that does not fit is not drawn without them: the window says that there are too many items
    view.code({ ...shared, friendGifts: Array.from({ length: 20 }, (_, at) => ({ code: createHash("sha256").update(`${at}`).digest("base64url") + "Q", own })) });
    await settle();
    expect(view.mounts).toHaveLength(3);
    expect(await readOrderCode("NXO2:@@@")).toBeNull();
    // an NXO1 code (base64url) still reads; with no time, older than 3 hours, or ahead of the reader's clock it is refused,
    // each with its own reason (owner, Dec 15; job 7: a guest phone a day off read as "more than 3 hours old")
    const nxo1 = (extra: object) => `NXO1:j${Buffer.from(JSON.stringify({ i: order.idempotencyKey, t: "1", l: [["Tea", 2, []]], ...extra })).toString("base64url")}`;
    const minute = Math.round(Date.now() / 6e4);
    expect(await readOrderCode(nxo1({ a: minute }))).toEqual({ orderId: order.idempotencyKey, tableNumber: "1", items: [{ name: "Tea", quantity: 2 }], orderedAt: minute * 6e4 });
    expect(await readOrderCode(nxo1({}))).toBe("no_time");
    expect(await readOrderCode(nxo1({ a: minute - 4 * 1440 }))).toBe("old");
    expect(await readOrderCode(value, Date.now() + 4 * 36e5)).toBe("old");
    expect(await readOrderCode(value, Date.now() - 864e5)).toBe("ahead");
  });

  it("carries the order's minute: the send time when known, else now, and is not drawn again for it (Dec 15)", async () => {
    const B45 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";
    const read = (text: string) => {
      const letters = text.slice(5), bytes: number[] = [];
      for (let i = 0; i < letters.length; i += 3) {
        const n = [...letters.slice(i, i + 3)].reduce((sum, c, k) => sum + B45.indexOf(c) * 45 ** k, 0);
        if (letters.length - i >= 3) bytes.push(n >> 8, n & 255); else bytes.push(n);
      }
      return JSON.parse(inflateRawSync(Buffer.from(bytes)).toString()) as { a: number };
    };
    const sent = Date.UTC(2026, 11, 15, 8, 30);
    const view = page(true);
    view.code({ ...body("Latte"), at: sent }, "ready");
    await settle();
    expect(read(view.mounts[0]!.value).a).toBe(sent / 6e4);
    view.code({ ...body("Latte"), at: sent + 36e5 }, "ready");   // the same order: the kept drawing, no new one
    await settle();
    expect(view.mounts).toHaveLength(1);
    const now = Date.now() / 6e4;
    view.code(body("Tea"), "ready");
    await settle();
    expect(Math.abs(read(view.mounts[1]!.value).a - now)).toBeLessThan(2);
  });

  it("draws no code for an order over 40 lines, and says why when it is opened (Job 8 item 4: no silent cut to 40)", async () => {
    const view = page();
    const big = { ...body("Latte"), items: Array.from({ length: 45 }, (_, index) => ({ name: `T${index}`, quantity: 1 })) };
    view.code(big, "ready");
    await settle();
    expect(view.mounts).toHaveLength(0);
    expect(view.opened()).toBe(false);
    view.code(big);
    await settle();
    expect(view.mounts).toHaveLength(0);
    expect(view.opened()).toBe(true);
    expect(view.html()).toContain("An order can have up to 40 different items. Remove some and send them as a second order.");
    // 40 lines still make a code
    view.code({ ...big, items: big.items.slice(0, 40) }, "ready");
    await settle();
    expect(view.mounts).toHaveLength(1);
  });

  it("is drawn while the guest is still in the cart, with the id the send will use", () => {
    const cart = readFileSync(new URL("../../workers/phase1-foundation/public/profile-assets/site/cart.js", import.meta.url), "utf8");
    // the id is chosen ahead; a resend of an order whose answer never came keeps its id; every attempt, sent or not and
    // also on a page with no pager (the waiter page tells orders apart by it), takes a fresh one next
    expect(cart).toContain("body.idempotencyKey = lost.sig === sig ? lost.key : window.SiteWaiterCode?.id?.(sig) || nextKey;");
    expect(cart).toContain("body = AT_TABLE && { ...order.body, ...window.SiteGroupCart?.body() };");
    expect(cart).toContain("finally { button.disabled = waiting; nextKey = crypto.randomUUID(); }");
    // drawn after each cart change and each typed field, never opened
    expect(cart).toContain("cartPage.addEventListener('input', codeAhead);");
    expect(cart).toContain("window.SiteGroup?.('ready'); codeAhead();");
    expect(cart).toContain("window.SiteWaiterCode(orderBody(table, phoneText).body, 'ready');");
  });
});

// The waiter page says "Already with the cashier" from this mark, so it must only be there when a staff phone rang.
describe("order code: the received mark", () => {
  const id = body("Latte").idempotencyKey;
  const marked = async (kept?: unknown, order: object = body("Latte")) => {
    const view = page(false, kept);
    view.code(order);
    await settle();
    return JSON.parse(Buffer.from(view.mounts[0]!.value.slice(6), "base64url").toString()) as { r?: number };
  };

  it("is there only after the send's own answer said a phone rang", async () => {
    expect((await marked([{ id, unrung: false }])).r).toBe(1);
    expect((await marked([{ id, unrung: true }])).r).toBeUndefined();   // the café has it, but no phone rang
    expect((await marked([{ id }])).r).toBeUndefined();   // kept by an older page, or found out later: not known
    expect((await marked([{ id: "another", unrung: false }])).r).toBeUndefined();
    expect((await marked()).r).toBeUndefined();   // never sent
    expect((await marked({ id })).r).toBeUndefined();   // one order kept alone, as an older cart.js read it
  });

  it("is kept false by the cart only for a new 202 that rang a phone", () => {
    const cart = readFileSync(new URL("../../workers/phase1-foundation/public/profile-assets/site/cart.js", import.meta.url), "utf8");
    const rule = new Function("reply", `let unrung; ${/unrung = !!reply\.unrung [^;]*;/.exec(cart)![0]} return unrung;`) as (reply: object) => boolean | undefined;
    expect(rule({ accepted: true })).toBe(false);
    expect(rule({ accepted: true, unrung: true })).toBe(true);
    expect(rule({ accepted: true, already: true, unrung: true })).toBe(true);
    // "already received" says nothing about a phone (the closed café's retry, routes/pager.ts), and an answer cut short says nothing
    expect(rule({ accepted: true, already: true })).toBeUndefined();
    expect(rule({})).toBeUndefined();
  });

  it("does not change what the cashier's scan reads", async () => {
    const view = page(true, [{ id, unrung: false }]);
    view.code(body("Latte"));
    await settle();
    const { readOrderCode } = await import("../../apps/owner/screens/counter/order-code-scan");
    expect(await readOrderCode(view.mounts[0]!.value)).toEqual({ orderId: id, tableNumber: "4", items: [{ name: "Latte", quantity: 1 }], orderedAt: expect.any(Number) });
  });
});

// An order line carries 8 choices (pager-request.js and the order route): a 9th was dropped without a word.
describe("a ninth choice", () => {
  it("is refused at Confirm, naming the item, before anything is sent", () => {
    const cart = readFileSync(new URL("../../workers/phase1-foundation/public/profile-assets/site/cart.js", import.meta.url), "utf8");
    const line = /const it = ITEMS\.find\(it => it\.options\[8\]\);[^\n]*/.exec(cart)![0];
    const confirm = new Function("ITEMS", "say", "SiteCopy", `${line} return "goes on";`) as (items: object[], say: (text: string) => void, copy: object) => string | undefined;
    const run = (choices: number) => {
      const said: string[] = [];
      const items = [{ name: "Tea", options: [] }, { name: "Bowl", options: Array.from({ length: choices }, () => ({})) }];
      return [confirm(items, (text) => { said.push(text); }, { t: (key: string, values: { max: number }) => key.replace("{max}", String(values.max)) }), said];
    };
    expect(run(8)).toEqual(["goes on", []]);
    expect(run(9)).toEqual([undefined, ["Choose up to 8: Bowl"]]);
    // the check comes before the order is built
    expect(cart.indexOf(line)).toBeLessThan(cart.indexOf("const order = orderBody(details.tableNumber"));
  });
});
