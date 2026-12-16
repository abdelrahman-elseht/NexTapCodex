import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { siteCopy } from "../../workers/phase1-foundation/src/profile-ui/site/site-copy";

// Exercises the browser request encoder without a DOM or transport.
const script = new URL("../../workers/phase1-foundation/public/profile-assets/site/pager-request.js", import.meta.url);
const context = createContext({ crypto: { randomUUID: () => "2f1a9be1-3344-4aec-a944-5a6ce991b12a" } });
runInContext(readFileSync(script, "utf8"), context);
const pagerRequest = (context as unknown as {
  SitePagerRequest: { body(input: unknown): unknown; endpoint(siteData: unknown): string | null };
}).SitePagerRequest;

describe("public pager request builder", () => {
  it("targets only a public slug embedded in site data", () => {
    expect(pagerRequest.endpoint({ publicPageSlug: "branch-one" })).toBe("/api/pager/branch-one");
    expect(pagerRequest.endpoint({ publicPageSlug: "a/b" })).toBe("/api/pager/a%2Fb");
    expect(pagerRequest.endpoint({ publicPageSlug: null })).toBeNull();
    expect(pagerRequest.endpoint({})).toBeNull();
  });

  it("creates a schema-shaped body from the cart's lines and trims names and options to their limits", () => {
    const long = "x".repeat(80);
    expect(pagerRequest.body({
      tableNumber: " 12 ",
      customerName: `  Ahmed\n  ${long} `,
      // the cart's own lines (cart.js ITEMS, cart-order.js fromStored): the item's id, qty and each choice as name and value
      items: [{ productId: "latte", name: ` ${long} `, qty: 2, priceMinor: 5000, options: [{ name: "Size", value: long }] }],
    })).toEqual({
      idempotencyKey: "2f1a9be1-3344-4aec-a944-5a6ce991b12a",
      tableNumber: "12",
      customerName: `Ahmed ${"x".repeat(34)}`,
      note: "",
      items: [{ id: "latte", name: "x".repeat(60), quantity: 2, options: [`Size: ${"x".repeat(54)}`] }],
    });
    // a quantity the server would refuse is kept within 1 to 99
    const quantities = [0, 120, 2.7, Number.NaN].map((qty) => (pagerRequest.body({ tableNumber: "1", items: [{ productId: "a", name: "A", qty }] }) as { items: Array<{ quantity: number }> }).items[0]?.quantity);
    expect(quantities).toEqual([1, 99, 2, 1]);
  });

  it("sends the guest's special instructions as one line of at most 100 characters, and an empty one when there are none", () => {
    const withNote = pagerRequest.body({ tableNumber: "4", items: [], note: `  Less ice\n\nplease ${"x".repeat(200)}` }) as { note?: string };
    expect(withNote.note?.startsWith("Less ice please x")).toBe(true);
    expect(Array.from(withNote.note ?? "")).toHaveLength(100);
    expect(pagerRequest.body({ tableNumber: "4", items: [], note: "   " })).toMatchObject({ note: "" });
  });

  it("caps the item and option counts and preserves a caller key for retries", () => {
    const items = Array.from({ length: 45 }, (_, index) => ({ productId: `p${index}`, name: ` Item ${index} `, qty: 1, options: Array(10).fill({ name: "Group", value: "option" }) }));
    const retryKey = "2f1a9be1-3344-4aec-a944-5a6ce991b12a";
    const result = pagerRequest.body({ idempotencyKey: retryKey, tableNumber: "4", items }) as {
      idempotencyKey: string; items: Array<{ name: string; options?: string[] }>;
    };
    expect(result.idempotencyKey).toBe(retryKey);
    expect(result.items).toHaveLength(40);
    expect(result.items[0]?.name).toBe("Item 0");
    expect(result.items[0]?.options).toHaveLength(8);
  });
});

describe("the network's order limit wait (rate_limited)", () => {
  // a clock the test moves by hand, so a second is one step and nothing really waits
  function clock() {
    let timer: (() => void) | null = null;
    let cleared = 0;
    const scope = createContext({ crypto: { randomUUID: () => "k" }, setInterval: (fn: () => void) => { timer = fn; return 1; }, clearInterval: () => { cleared += 1; timer = null; } });
    runInContext(readFileSync(script, "utf8"), scope);
    const countdown = (scope as unknown as { SitePagerRequest: { countdown(seconds: number, show: (left: number) => void, done: () => void): () => void } }).SitePagerRequest.countdown;
    return { countdown, second: () => timer?.(), running: () => timer !== null, cleared: () => cleared };
  }

  it("counts the server's 60 seconds down once a second on the phone, then finishes once", () => {
    const c = clock();
    const shown: number[] = [];
    let done = 0;
    c.countdown(60, (left) => shown.push(left), () => { done += 1; });
    expect(shown).toEqual([60]);
    for (let i = 0; i < 59; i += 1) c.second();
    expect(shown.slice(0, 3)).toEqual([60, 59, 58]);
    expect(shown.at(-1)).toBe(1);
    expect(done).toBe(0);
    c.second();
    expect(done).toBe(1);
    expect(c.running()).toBe(false);
    expect(shown).toHaveLength(60);
  });

  it("can be stopped, and finishes at once for a wait of zero", () => {
    const c = clock();
    const shown: number[] = [];
    const stop = c.countdown(5, (left) => shown.push(left), () => {});
    c.second();
    stop();
    expect(c.running()).toBe(false);
    expect(shown).toEqual([5, 4]);
    let done = 0;
    c.countdown(0, () => {}, () => { done += 1; });
    expect(done).toBe(1);
  });

  it("is worded in English and Arabic with the seconds filled in", () => {
    expect(siteCopy("en")("Too many orders from this network. Try again in {s} s", { s: 42 })).toBe("Too many orders from this network. Try again in 42 s");
    expect(siteCopy("ar")("Too many orders from this network. Try again in {s} s", { s: 42 })).toBe("طلبات كثيرة من هذه الشبكة. حاول مرة أخرى بعد 42 ث");
  });

  it("is what cart.js shows for rate_limited, keeps Send off until 0, and leaves order_limit's own message alone", () => {
    const cart = readFileSync(new URL("../../workers/phase1-foundation/public/profile-assets/site/cart.js", import.meta.url), "utf8");
    expect(cart).toContain("if (reply.error === 'rate_limited') { startNetworkWait(Math.ceil(Number(reply.retryAfterSeconds)) || 60); return; }");
    expect(cart).toContain("SitePagerRequest.countdown(seconds, left => show(SiteCopy.t('Too many orders from this network. Try again in {s} s', { s: left }), true)");
    expect(cart).toContain("confirm.disabled = off;");
    expect(cart).toContain("finally { button.disabled = waiting; nextKey = crypto.randomUUID(); }");
    expect(cart).toContain("status.textContent = SiteCopy.t(reply.message || 'Please wait a moment and try again', reply);");
  });
});
