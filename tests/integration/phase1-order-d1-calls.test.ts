// D1 calls a guest's order and later calls make, with nothing held by the Worker isolate (one db.batch is one call), and the signed
// page cookie (routes/guest-page-cookie.ts): the shared D1's limit is reached by calls, not by their size (load test). Also that
// the phones read with the page (domain/order-page-read.ts) never bring back one removed while the order came in.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../../workers/phase1-foundation/src/index";
import { forgetOrderPages } from "../../workers/phase1-foundation/src/domain/order-page-memory";
import { pagerPublicKeyCacheBust } from "../../workers/phase1-foundation/src/domain/pager-push";
import { GiftShop, json } from "../fixtures/loyalty-gift-shop";
import { fakeOrderBook, type FakeOrderBook } from "../fixtures/order-book-object-fake";

let shop: GiftShop;
let raw: GiftShop["env"]["DB"];
/** Every call made to D1, as the SQL it ran ("batch of 2: …" for a batch), and "book" where the order was handed to its order book. */
let calls: string[] = [];
/** The card on the last order handed to its order book, as its ring carries it. */
let rungCard: unknown;
let afterBatch: (() => Promise<void>) | null = null;
let table = 0;

type Statement = Record<string, (...args: unknown[]) => unknown>;
function counted(db: GiftShop["env"]["DB"]): GiftShop["env"]["DB"] {
  const inner = new WeakMap<object, { statement: unknown; sql: string }>();
  const wrap = (statement: Statement, sql: string): unknown => {
    const proxy = new Proxy(statement, { get: (target, name) => {
      if (name === "bind") return (...args: unknown[]) => wrap(target.bind!(...args) as Statement, sql);
      const value = (target as Record<string | symbol, unknown>)[name];
      if (typeof value !== "function") return value;
      return (...args: unknown[]) => { calls.push(sql); return (value as (...all: unknown[]) => unknown).apply(target, args); };
    } });
    inner.set(proxy, { statement, sql });
    return proxy;
  };
  return new Proxy(db, { get: (target, name) => {
    if (name === "prepare") return (sql: string) => wrap(target.prepare(sql) as unknown as Statement, sql);
    if (name === "batch") return async (statements: object[]) => {
      calls.push(`batch of ${statements.length}: ${statements.map((one) => inner.get(one)!.sql).join(" | ")}`);
      const results = await target.batch(statements.map((one) => inner.get(one)!.statement) as never);
      await afterBatch?.();
      return results;
    };
    const value = (target as unknown as Record<string | symbol, unknown>)[name];
    return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(target) : value;
  } }) as GiftShop["env"]["DB"];
}

let book: FakeOrderBook;
const push = () => vi.mocked(fetch).mock.calls.map(([address]) => String(address));
/** What the Worker isolate holds is forgotten, as on one that has not served this page. */
const cold = () => { forgetOrderPages(); pagerPublicKeyCacheBust(); calls = []; };

beforeAll(async () => {
  shop = await GiftShop.open("order-d1-calls");
  raw = shop.env.DB;
  // with a bot token, so the alert about orders nobody confirmed is on, and what the object itself asks of D1 is counted too
  book = fakeOrderBook(counted(raw), { TELEGRAM_BOT_TOKEN: "1:test" });
  const namespace = { idFromName: book.namespace.idFromName, get: (id: string) => new Proxy(book.namespace.get(id), { get: (stub, name) => {
    const value = (stub as unknown as Record<string | symbol, unknown>)[name];
    return typeof value === "function" ? (...args: unknown[]) => { if (name === "guard") { calls.push("book"); rungCard = (args[1] as { ring?: { message: { card?: unknown } } }).ring?.message.card; } return (value as (...all: unknown[]) => unknown)(...args); } : value;
  } }) };
  shop.env.DB = counted(raw);
  shop.env.ORDER_BOOK = namespace as unknown as NonNullable<GiftShop["env"]["ORDER_BOOK"]>;
});
afterAll(async () => { await shop?.close(); });
beforeEach(() => { afterBatch = null; vi.mocked(fetch).mockClear(); cold(); });

const send = (change: Record<string, unknown> = {}, slug = "branch-a", cookie = `nx_pager=${crypto.randomUUID()}`, env = shop.env) => app.request(`/api/pager/${slug}`, { method: "POST",
  headers: { "content-type": "application/json", "cf-connecting-ip": "192.0.2.10", cookie },
  body: JSON.stringify({ idempotencyKey: crypto.randomUUID(), tableNumber: String(++table), customerName: "Sara", items: [{ id: "latte-a", name: "Latte", quantity: 1 }], ...change }) }, env);
/** The calls made before the order was handed to its order book, which writes it. */
const beforeWrite = () => calls.slice(0, calls.indexOf("book"));
const pageCookie = (response: Response) => response.headers.getSetCookie().find((line) => line.startsWith("nx_page="));
const ask = (path: string, body: unknown, cookie: string, slug = "branch-a") => app.request(`/api/pager/${slug}${path}`, { method: "POST",
  headers: { "content-type": "application/json", "cf-connecting-ip": "192.0.2.10", cookie }, body: JSON.stringify(body) }, shop.env);
const slugReads = () => calls.filter((sql) => sql.includes("FROM slug_registry WHERE slug=?") && sql.startsWith("SELECT page_id")).length;
/** An accepted order and the cookies its phone then holds. */
async function accepted(slug = "branch-a") {
  const device = `nx_pager=${crypto.randomUUID()}`, response = await send({}, slug, device);
  expect(response.status).toBe(202);
  return { orderId: (await json(response)).orderId as string, device, page: pageCookie(response)!.split(";")[0]! };
}

describe("D1 calls before an order is written", () => {
  it("is one without a number, and the push and the ring make no other", async () => {
    const response = await send();
    expect(response.status).toBe(202);
    expect(beforeWrite()).toEqual([expect.stringMatching(/^batch of 2: SELECT p\.id AS pageId.*pager_push_subscriptions/s)]);
    expect(calls.slice(calls.indexOf("book") + 1)).toEqual([]);
    expect(push()).toEqual(["https://push.example.test/a"]);
  });

  it("is the same for the order that sets the alert for an order nobody confirmed, and its confirm and refresh ask for nothing", async () => {
    const page = [...book.objects.keys()][0]!;
    book.restart(page);
    book.alarms.set(page, Date.now() + 3_600_000);
    const { orderId, device } = await accepted();
    expect(calls).toHaveLength(2);
    expect(book.alarms.get(page)! - Date.now()).toBeLessThanOrEqual(5 * 60_000);
    calls = [];
    const object = book.namespace.get(page);
    expect(await object.confirm(page, orderId, "Mona", 0, "now")).toMatchObject({ mark: { ok: true } });
    expect(await object.guestView(page, orderId, device)).toMatchObject({ state: "confirmed" });
    await object.marks(page, 0);
    expect(calls).toEqual([]);
  });

  it("is two with a number: the page, then the customer's card", async () => {
    await shop.program();
    cold();
    expect((await send({ phone: "01012345678" })).status).toBe(202);
    expect(beforeWrite()).toEqual([expect.stringContaining("batch of 2:"), expect.stringContaining("loyalty_cards")]);
    await shop.reset();
  });

  it("is the same two with a gift ready, which the card then names: the oldest, whatever the cafe gives now", async () => {
    await shop.program();
    if (!shop.cookie) await shop.signIn();
    const phone = "01012345678", ordered = async () => {
      cold();
      expect((await send({ phone })).status).toBe(202);
      expect(beforeWrite()).toEqual([expect.stringContaining("batch of 2:"), expect.stringContaining("loyalty_cards")]);
      return rungCard;
    };
    await shop.stamps(2, phone);
    expect(await ordered()).toEqual({ stamps: 2, needed: 3, ready: 0, taken: 0 });
    await shop.stamps(1, phone);
    const latte = { en: "A free latte", ar: "لاتيه مجاني" };
    expect(await ordered()).toEqual({ stamps: 0, needed: 3, ready: 1, taken: 0, gift: latte });
    const half = { en: "50% off your order", ar: "خصم 50% على طلبك" };
    expect((await shop.program({ rewardEn: half.en, rewardAr: half.ar, gift: { kind: "deal", deal: { kind: "order_off", pct: 50 } } })).status).toBe(200);
    await shop.stamps(3, phone);
    expect(await ordered()).toEqual({ stamps: 0, needed: 3, ready: 2, taken: 0, gift: latte });
    await shop.stamps(3, "01099999444");
    cold();
    await send({ phone: "01099999444" });
    expect(rungCard).toMatchObject({ ready: 1, gift: half });
    await shop.reset();
  });

  it("does not read the phones again while this isolate holds them", async () => {
    await send();
    calls = [];
    expect((await send()).status).toBe(202);
    expect(beforeWrite()).toEqual([expect.stringMatching(/^SELECT p\.id AS pageId/)]);
    expect(push()).toHaveLength(2);
  });

  it("does not ring or hold a phone removed while the order came in", async () => {
    const row = await raw.prepare("SELECT * FROM pager_push_subscriptions WHERE id='s-a'").first<Record<string, unknown>>();
    // removed, and the list cleared, after D1 answered with it and before the order went on
    afterBatch = async () => { afterBatch = null; await raw.prepare("DELETE FROM pager_push_subscriptions WHERE id='s-a'").run(); pagerPublicKeyCacheBust("branch-a"); };
    const response = await send();
    expect([response.status, (await json(response)).unrung]).toEqual([202, true]);
    expect(push()).toEqual([]);
    calls = [];
    await send();
    expect(push()).toEqual([]);
    await raw.prepare(`INSERT INTO pager_push_subscriptions (${Object.keys(row!).join(",")}) VALUES (${Object.keys(row!).map(() => "?").join(",")})`).bind(...Object.values(row!)).run();
  });
});

describe("the signed page cookie", () => {
  it("is set on every accepted order, for this slug's calls only, and holds the page id and a signature", async () => {
    const device = `nx_pager=${crypto.randomUUID()}`, id = crypto.randomUUID();
    const first = await send({ idempotencyKey: id, tableNumber: "90" }, "branch-a", device);
    expect(pageCookie(first)).toMatch(/^nx_page=branch-a\.[0-9a-f]{32}; Max-Age=2592000; Path=\/api\/pager\/branch-a; HttpOnly; Secure; SameSite=Strict$/);
    const again = await send({ idempotencyKey: id, tableNumber: "90" }, "branch-a", device);
    expect([again.status, (await json(again)).already, pageCookie(again)]).toEqual([202, true, pageCookie(first)]);
    // the same id within the dedupe limit's minute
    const retried = await send({ idempotencyKey: id, tableNumber: "90" }, "branch-a", device, { ...shop.env, PAGER_DEDUPE_LIMITER: { limit: async () => ({ success: false }) } as never });
    expect([retried.status, pageCookie(retried)]).toEqual([202, pageCookie(first)]);
    expect((await send({ items: [] })).headers.getSetCookie()).toEqual([]);
  });

  it("is not set, and the read stays, without the loyalty secret", async () => {
    const response = await send({}, "branch-a", undefined, { ...shop.env, APP_ENV: "staging" });
    expect(response.status).toBe(202);
    expect(pageCookie(response)).toBeUndefined();
  });

  it("spares every later call of that phone the read of the page, also in a new isolate", async () => {
    const { orderId, device, page } = await accepted(), cookie = `${device}; ${page}`;
    const sub = { endpoint: "https://fcm.googleapis.com/x", keys: { p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" } };
    for (const [path, body] of [["/status", { orderId }], ["/got", { orderId }], ["/notify", { orderId, sub, path: "/b/branch-a", lang: "en" }], ["/cancel", { orderId }]] as const) {
      cold();
      expect((await ask(path, body, cookie)).status, path).toBe(200);
      expect(slugReads(), path).toBe(0);
      // the same call without the cookie reads it once, as before
      if (path === "/cancel") continue;
      cold();
      await ask(path, body, device);
      expect(slugReads(), path).toBe(1);
    }
    cold();
    const status = await ask("/status", { orderId }, cookie);
    expect([status.status, await status.json(), calls]).toEqual([200, { state: "cancelled" }, []]);
  });

  it("opens the live connection with no D1 call", async () => {
    const { orderId, device, page } = await accepted();
    const live = (cookie: string) => app.request("/api/pager/branch-a/live", { headers: { Upgrade: "websocket", "Sec-WebSocket-Protocol": orderId, cookie } },
      { ...shop.env, ORDER_BOOK: { idFromName: (name: string) => name, get: () => ({ fetch: async (address: string) => new Response(address) }) } as never });
    cold();
    expect(await (await live(`${device}; ${page}`)).text()).toContain("page=branch-a");
    expect(calls).toEqual([]);
    expect(await (await live(device)).text()).toContain("page=branch-a");
    expect(slugReads()).toBe(1);
  });

  it("reads the page as before for a cookie that is missing, changed, wrongly signed, or of another slug", async () => {
    const { orderId, device, page } = await accepted(), other = await accepted("branch-b");
    const signed = page.slice("nx_page=".length), signature = signed.split(".")[1]!;
    const forged = ["", "nx_page=", "nx_page=branch-a", `nx_page=.${signature}`, `nx_page=branch-a.${"0".repeat(32)}`, `nx_page=branch-a.${signature.slice(1)}`,
      `nx_page=branch-b.${signature}`, `nx_page=%E0%A4%A.${signature}`, other.page];
    for (const value of forged) {
      cold();
      const status = await ask("/status", { orderId }, `${device}; ${value}`);
      expect([status.status, await status.json(), slugReads()], value).toEqual([200, { state: "waiting" }, 1]);
    }
  });
});

it("friends' gifts cost one read a card and one hold for all of them", async () => {
  await shop.program({ gift: { kind: "deal", deal: { kind: "order_off", pct: 50 } } });
  if (!shop.cookie) await shop.signIn();
  const gifts = await Promise.all(["01099999111", "01099999222", "01099999333"].map(async (phone) => { await shop.stamps(3, phone); return shop.code(phone); }));
  const items = [{ id: "latte-a", name: "Latte", quantity: 3 }], [gift, ...friends] = gifts, costs: number[] = [];
  for (const change of [{ expectTotalMinor: 16500 }, { gift, own: [1], expectTotalMinor: 13750 }, { gift, own: [1], friendGifts: friends.map((code) => ({ code, own: [1] })), expectTotalMinor: 8250 }]) {
    cold();
    const sent = await send({ items, ...change });
    expect(sent.status).toBe(202);
    costs.push(beforeWrite().length);
    await shop.staff(`branch-a/pager/orders/${(await json(sent)).orderId}`, { action: "ignore" });
  }
  expect(costs.map((cost) => cost - costs[0]!)).toEqual([0, 2, 4]);
});
