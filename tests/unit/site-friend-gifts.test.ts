// Friends' gifts in a shared cart on the phone that orders (site/friend-gifts.js, with the page's real cart-split.js, gift.js, gift-line.js and
// cart-order.js): whose gift is on the bill under whose name, what each person pays, what the order carries, and the line for a gift that is
// gone. Excludes the formula over many carts (gift-pricing.test.ts), the friend's code (site-group-cart-codes.test.ts) and how it looks (browser).
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";

const site = new URL("../../workers/phase1-foundation/public/profile-assets/site/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, site), "utf8");
const AHMED = "A".repeat(44), SARA = "S".repeat(44);
const half = { deal: { id: "gift", kind: "order_off", pct: 50 } };
type Deal = { name: string; minor: number; who?: string; kind: string };
type Sums = { totalMinor: number; deals: Deal[] };
type Body = { friendGifts?: Array<{ code: string; own: number[] }> };

/** Ahmed's phone with his kebab (200) and Sara's fatta (100). `answer`: what the café says of Sara's code. */
async function cart(input: { lang?: string; mine?: boolean; answer?: unknown; status?: number; mode?: string } = {}) {
  const lang = input.lang ?? "en", items = [["kebab", 200], ["fatta", 100]].map(([id, price]) => ({ productId: id, key: id, name: id, qty: 1, price, options: [] }));
  const from = { s1: { t: 1, n: 0, lines: [[JSON.stringify(["fatta", []]), 1]], g: SARA } };
  const store: Record<string, unknown> = { "nextap:group:p1": { at: Date.now(), ids: [], members: [{ id: "s1", name: "Sara", phone: "" }], from },
    ...(input.mine === false ? {} : { "nextap:stamps:cafe": { code: AHMED, card: { rewardsReady: 1, rewardEn: "Half off", rewardAr: "نصف السعر", gift: half } }, "nextap:use:cafe": AHMED }) };
  const asked: Array<{ path: string; body: string }> = [], hosts: Array<{ innerHTML?: string; parentNode?: unknown }> = [];
  const summary = { prepend: (host: { parentNode?: unknown }) => { host.parentNode = summary; } };
  let sums: Sums = { totalMinor: 0, deals: [] };
  const context: Record<string, unknown> = {
    setTimeout, CURRENCY: "EGP", PRODUCTS: items.map((item) => ({ id: item.productId, name: item.name, options: [] })),
    __nextapSiteData: { publicPageSlug: "cafe", catalog: { pageId: "p1" }, settings: {} }, SiteEscape: { html: String }, SiteCopy: { t: String },
    document: { documentElement: { lang }, head: { append: () => undefined }, querySelector: () => null, getElementById: () => summary,
      createElement: () => { const host: { parentNode?: unknown; [more: string]: unknown } = { addEventListener: () => undefined, classList: { toggle: () => undefined }, remove() { host.parentNode = null; } }; hosts.push(host); return host; } },
    localStorage: { getItem: (key: string) => key in store ? JSON.stringify(store[key]) : null, setItem: (key: string, value: string) => { store[key] = JSON.parse(value); } },
    fetch: (path: string, { body }: { body: string }) => { asked.push({ path, body }); return Promise.resolve({ ok: (input.status ?? 200) < 400, status: input.status ?? 200, json: () => Promise.resolve(input.answer ?? { state: "card", code: true, rewardEn: "Half off", rewardAr: "نصف السعر", gift: half }) }); },
    Cart: { gift: () => undefined, rolled: String, roll: (el: { innerHTML: string }, html: string) => { el.innerHTML = html; }, sync: () => { price(); } },
  };
  context.window = context;
  createContext(context);
  const split = () => context.SiteSplit as { rows(items: unknown[], lineOf: (it: { price: number }) => number): unknown; gifts(): Body | undefined; pay(host: unknown, plain: Sums, fees: unknown, sums: Sums): void };
  const order = () => context.SiteCartOrder as { amounts(lines: unknown[], charges: object, mode: string): Sums };
  const gifts = () => context.SiteGiftLine as ((reason?: string, gone?: unknown, body?: unknown) => void) & { amounts(lines: unknown[], charges: object, mode: string, now: Date): Sums; body(): object | undefined };
  const lines = items.map((item) => ({ ...item, priceMinor: Number(item.price) * 100 })), mode = input.mode ?? "dine_in";
  const price = () => { if (!context.SiteGiftLine) return; split().rows(items, (it) => it.price); sums = gifts().amounts(lines, {}, mode, new Date()); };
  for (const file of ["../profile-cart-routing.js", "cart-order.js", "cart-split.js"]) runInContext(read(file), context);
  split().rows(items, (it) => it.price);
  const early = split().gifts();
  for (const file of ["gift.js", "gift-line.js", "friend-gifts.js"]) runInContext(read(file), context);
  await new Promise((done) => setTimeout(done, 5));
  const pays = () => {
    const cells: Record<string, { innerHTML: string; hidden?: boolean }> = {};
    split().pay({ querySelector: (at: string) => (cells[at] ??= { innerHTML: "" }) }, order().amounts(lines, {}, mode), {}, sums);
    return Object.values(cells).filter((cell) => !cell.hidden).map((cell) => cell.innerHTML.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim());
  };
  return { early, asked, pays, sums: () => sums, body: () => JSON.parse(JSON.stringify({ ...split().gifts(), ...gifts().body() })) as Body, gone: (reason: string | undefined, gone: unknown, body: unknown) => { gifts()(reason, gone, body); price(); },
    said: () => hosts.filter((host) => host.parentNode === summary).map((host) => host.innerHTML!.replace(/<[^>]*>|[\u2068\u2069]/g, "")) };
}

describe("a friend's gift beside the sender's", () => {
  it("is on the bill under the friend's name, each comes off its own person's part, and the order carries both", async () => {
    const page = await cart();
    expect([page.sums().totalMinor, page.sums().deals.map(({ name, minor }) => [name.replace(/[\u2068\u2069]/g, ""), minor])]).toEqual([15000, [["Your gift: Half off", 10000], ["Sara's gift: Half off", 5000]]]);
    expect(page.pays().join("|").replace(/[\u2068\u2069]/g, "")).toBe("Subtotal 200.00 · Total 100.00 EGP|Your gift: Half off -100.00|Subtotal 100.00 · Total 50.00 EGP|Sara's gift: Half off -50.00");
    expect(page.body()).toEqual({ gift: AHMED, own: [1, 0], friendGifts: [{ code: SARA, own: [0, 1] }] });
    expect([page.said(), page.asked]).toEqual([[], [{ path: "/api/loyalty/card/cafe", body: JSON.stringify({ code: SARA, gift: 1 }) }]]);
  });

  it("works when only the friend has one, and in Arabic", async () => {
    const page = await cart({ mine: false, lang: "ar" });
    expect([page.sums().totalMinor, page.sums().deals[0]!.name, page.body()]).toEqual([25000, "هدية \u2068Sara\u2069: نصف السعر", { friendGifts: [{ code: SARA, own: [0, 1] }] }]);
  });

  it("goes with the order while its worth is not known, so it is never left out without a word", async () => {
    const page = await cart({ status: 503 });
    expect([page.early, page.body().friendGifts, page.sums().totalMinor]).toEqual([{ friendGifts: [{ code: SARA, own: [0, 1] }] }, [{ code: SARA, own: [0, 1] }], 20000]);
  });
});

describe("a friend's gift that cannot be used", () => {
  it("gone at the send: the bill says whose and why, has the new total, and the next order goes without it", async () => {
    const page = await cart();
    page.gone(undefined, [{ at: 0, why: "used" }], page.body());
    expect([page.said(), page.sums().totalMinor, page.body()]).toEqual([["Sara's gift was already used."], 20000, { gift: AHMED, own: [1, 0] }]);
  });

  it.each([
    [{ answer: { state: "card", code: true, held: true, gift: half } }, "Sara's gift is in another order now."],
    [{ answer: { state: "none" }, status: 404 }, "Sara's gift no longer works."],
    [{ answer: { state: "card", code: true, rewardEn: "x", gift: { deal: { ...half.deal, minSubtotalMinor: 20000 } } } }, "Sara's gift is not used on this order. It stays saved."],
    [{ answer: { state: "card", code: false }, lang: "ar" }, "هدية Sara استُخدمت من قبل."],
  ])("known before the send: %#", async (input, words) => {
    const page = await cart(input);
    expect([page.said(), page.sums().totalMinor, page.body().friendGifts]).toEqual([[words], 20000, undefined]);
  });
});
