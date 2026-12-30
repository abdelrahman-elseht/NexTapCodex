// Sales and order history by plan (owner, 2026-12-30; routes/owner-order-history.ts, domain/plan-sales-view.ts): tier 1 reads
// neither; without Pro the last 7 café days and the 3 items that sold most; with Pro everything kept. Advice is Pro, its guest
// lists tier 3 Pro, regular customers tier 3. The real migrations and the real writes of a day (dayWrites), with a fixed clock.
// Every guest, item and amount here is made up and different, so an older one that slips into a short answer is seen.
import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { dayIn, hourIn, orderBook } from "../../workers/phase1-foundation/src/domain/order-book";
import { summarise, type DayItem, type DaySales } from "../../workers/phase1-foundation/src/domain/order-day-summary";
import { dayWrites } from "../../workers/phase1-foundation/src/domain/order-history-store";
import { orderRecord, shiftDay, type SavedOrder } from "../../workers/phase1-foundation/src/domain/order-records";
import type { SalesAnswer } from "../../workers/phase1-foundation/src/domain/order-sales";
import { shortSales } from "../../workers/phase1-foundation/src/domain/plan-sales-view";

const migrations = resolve("infra/cloudflare/d1/migrations");
const ZONE = "Africa/Cairo", PAGE = "cafe-branch", TODAY = "2026-12-30";
const NOW = Date.parse(`${TODAY}T15:00:00Z`);
const base = `/owner/businesses/cafe/pages/${PAGE}/pager`;
const headers = { "x-local-test-owner": "sales-owner", "x-local-test-owner-email": "sales-owner@example.test", "x-owner-grant-revision": "1",
  "x-owner-service-revision": "1", "x-owner-assignment-revision": "1", "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0" };

type Guest = { name: string; phone: string };
/** Three orders, 44, 7 and 6 days old: a regular customer. */
const RANA: Guest = { name: "Rana Regular", phone: "01055500001" };
/** Three orders, 44 to 42 days old, then silence: a regular who stopped. */
const SAMIR: Guest = { name: "Samir Stopped", phone: "01055500002" };
const guest = (age: number): Guest => ({ name: `Guest aged ${age}`, phone: `010777${String(age).padStart(5, "0")}` });
/** The one order of `guest(age)`: its own item, at a price no other order has. */
const own = (age: number) => ({ item: `Dish aged ${age}`, minor: 700_000 + age * 11 });
/** Days with orders. 46 and 100 are past the 45 days that full orders are kept. */
const AGES = [6, 7, 42, 43, 44, 46, 100];
const OLD = AGES.filter((age) => age > 6);

const dayAt = (age: number) => shiftDay(TODAY, -age);
function order(id: string, age: number, who: Guest, item: string, minor: number): SavedOrder {
  const at = NOW - age * 86_400_000;
  const record = orderRecord({ tableNumber: "4", customerName: who.name, phone: who.phone, items: [{ name: item, quantity: 1, minor }],
    prices: { subtotalMinor: minor, serviceMinor: 0, taxMinor: 0, deliveryFeeMinor: 0, totalMinor: minor, currency: "EGP" } },
  { lines: [{ id: item.toLowerCase().replaceAll(" ", "-") }], offerIds: [] });
  return { id, at, state: "confirmed", doneAt: at + 90_000, kind: "dine_in", sale: record.sale, who: record.who! };
}
const ordersOf = (age: number): SavedOrder[] => [
  order(`own-${age}`, age, guest(age), own(age).item, own(age).minor),
  ...([44, 7, 6].includes(age) ? [order(`rana-${age}`, age, RANA, "Tea", 1_000)] : []),
  ...([44, 43, 42].includes(age) ? [order(`samir-${age}`, age, SAMIR, "Tea", 1_000)] : []),
];

let miniflare: Miniflare;
let env: Env;

beforeAll(async () => {
  miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
    d1Databases: { DB: "plans-part1-sales" }, kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
  const DB = await miniflare.getD1Database("DB") as unknown as Env["DB"];
  for (const name of (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort()) {
    const source = (await readFile(join(migrations, name), "utf8")).replace(/^\s*--.*$/gm, "");
    for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) {
      if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await DB.prepare(statement).run();
    }
  }
  env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false",
    OWNER_ACCESS_ISSUER: "https://owner.cloudflareaccess.com", OWNER_ACCESS_AUD: "owner-audience", DB,
    LOOKUP_CACHE: await miniflare.getKVNamespace("LOOKUP_CACHE") as unknown as Env["LOOKUP_CACHE"],
    ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } as unknown as Env["ASSETS"] } as Env;
  const page = (id: string, parent: string | null) => DB.prepare(
    "INSERT INTO business_pages (id,business_id,parent_page_id,title,slug,page_kind,created_at,updated_at) VALUES (?,'cafe',?,?,?,?,'now','now')")
    .bind(id, parent, id, id, parent ? "branch" : "main");
  await DB.batch([
    DB.prepare("INSERT INTO businesses (id,name,plan_tier,plan_pro,created_at,updated_at) VALUES ('cafe','cafe','T2',0,'now','now')"),
    page("cafe-main", null), page(PAGE, "cafe-main"),
    DB.prepare("INSERT INTO owner_business_grant_state (business_id,revision,updated_at) VALUES ('cafe',1,'now')"),
    DB.prepare("INSERT INTO owner_identities (id,issuer,subject,verified_email,email_key,created_at,updated_at) VALUES ('owner-id','https://owner.cloudflareaccess.com','sales-owner','sales-owner@example.test','sales-owner@example.test','now','now')"),
    DB.prepare("INSERT INTO owner_memberships (id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES ('owner-member','owner-id','cafe','owner',1,'now','now')"),
    DB.prepare("INSERT INTO owner_service_settings (business_id,enabled,grant_revision,updated_at) VALUES ('cafe',1,1,'now')"),
    DB.prepare("INSERT INTO owner_page_assignment_state (page_id,revision,updated_at) VALUES (?,1,'now')").bind(PAGE),
    DB.prepare("INSERT INTO owner_page_module_assignments (page_id,module_id,assigned,revision,updated_at) VALUES (?,'profile',1,1,'now')").bind(PAGE),
  ]);
  for (const age of AGES) {
    const orders = ordersOf(age);
    await DB.batch(await dayWrites(DB, PAGE, dayAt(age), summarise(orders, (at) => hourIn(at, ZONE)), 0, orders, "now"));
  }
});
afterAll(async () => { await miniflare?.dispose(); });
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  return () => { vi.useRealTimers(); };
});

const plan = (tier: string, pro: 0 | 1) => env.DB.prepare("UPDATE businesses SET plan_tier=?,plan_pro=? WHERE id='cafe'").bind(tier, pro).run();
async function ask(path: string) {
  const response = await app.request(base + path, { headers }, env);
  const text = await response.text();
  return { status: response.status, cache: response.headers.get("cache-control"), text, body: JSON.parse(text) as Record<string, unknown> };
}
/** Nothing of the days older than 7: no day, guest, number, item or amount. */
function expectNothingOld(text: string) {
  for (const age of OLD) for (const part of [dayAt(age), guest(age).name, guest(age).phone, own(age).item, String(own(age).minor), `own-${age}`, `rana-${age}`, `samir-${age}`]) {
    expect(text, `${part} (${age} days old)`).not.toContain(part);
  }
  expect(text).not.toContain(SAMIR.phone);
}
type History = { keptDays: number; since: string | null; more: string | null; locked?: unknown; days?: Array<{ day: string; confirmed: number; money: Record<string, number> }>; orders: Array<{ id: string }> };
const history = async (query = "") => { const answer = await ask(`/history${query}`); return { ...answer, body: answer.body as unknown as History }; };

describe("the six plans", () => {
  const refused = (feature: string, need: Record<string, unknown>) => ({ error: "feature_not_entitled", feature, ...need });
  const noOrders = refused("cashierRing", { requiredTier: 2 }), noRegulars = refused("regulars", { requiredTier: 3 });
  it.each([
    ["T1", 0, noOrders, noOrders, refused("fullSales", { requiredTier: 2, requiredPro: true }), noRegulars],
    ["T1", 1, noOrders, noOrders, refused("fullSales", { requiredTier: 2 }), noRegulars],
    ["T2", 0, "short", "short", refused("fullSales", { requiredTier: 2, requiredPro: true }), noRegulars],
    ["T2", 1, "full", "full", "no guests", noRegulars],
    ["T3", 0, "short", "short", refused("fullSales", { requiredTier: 2, requiredPro: true }), "short"],
    ["T3", 1, "full", "full", "full", "full"],
  ] as const)("%s with Pro %i", async (tier, pro, ...expected) => {
    await plan(tier, pro);
    for (const [index, path] of ["/history", "/sales", "/sales/advice", "/sales/regulars"].entries()) {
      const want = expected[index]!, { status, body, cache, text } = await ask(path);
      expect(cache, path).toBe("private, no-store");
      if (typeof want === "object") {
        expect(status, path).toBe(403);
        expect(body, path).toEqual(want);
        expect(text).not.toMatch(/Guest|Rana|Samir|0105|0107/);
        continue;
      }
      expect(status, path).toBe(200);
      expect(body.locked, path).toEqual(want === "short" ? { pro: true } : want === "no guests" ? { guests: { requiredTier: 3 } } : undefined);
    }
  });

  it("refuses a tier it does not know", async () => {
    await plan("T4", 1);
    for (const path of ["/history", "/sales", "/sales/advice", "/sales/regulars"]) expect((await ask(path)).status, path).toBe(403);
  });
});

describe("without Pro", () => {
  it.each(["T2", "T3"])("%s reads the last 7 days of orders, today included, and nothing older however it asks", async (tier) => {
    await plan(tier, 0);
    const { body, text } = await history();
    expectNothingOld(text);
    expect(body).toMatchObject({ keptDays: 7, since: dayAt(6), more: null, locked: { pro: true } });
    expect(body.orders.map((one) => one.id).sort()).toEqual(["own-6", "rana-6"]);
    expect(text).toContain(guest(6).phone);
    expect(body.days).toEqual([expect.objectContaining({ day: dayAt(6), confirmed: 2, money: { EGP: own(6).minor + 1_000 } })]);
    for (const before of [dayAt(5), dayAt(6), dayAt(7), dayAt(43), dayAt(99), "2020-01-01", "2030-01-01"]) {
      const older = await history(`?before=${before}`);
      expect(older.status).toBe(200);
      expectNothingOld(older.text);
      expect(older.body, before).toMatchObject({ more: null, locked: { pro: true } });
      expect(older.body.orders).toHaveLength(before > dayAt(6) ? 2 : 0);
    }
  });

  it("gives Sales each day's money and order count and the top items, with no other part, and `all` gives no more", async () => {
    await plan("T2", 0);
    for (const path of ["/sales", "/sales?all=1"]) {
      const { body, text } = await ask(path);
      expectNothingOld(text);
      expect(body).toEqual({ today: TODAY, locked: { pro: true },
        days: [{ day: dayAt(6), confirmed: 2, money: { EGP: own(6).minor + 1_000 }, unpriced: 0 }],
        top: [{ name: own(6).item, ar: own(6).item, quantity: 1, minor: own(6).minor }, { name: "Tea", ar: "Tea", quantity: 1, minor: 1_000 }] });
      expect(text).not.toMatch(/Rana|Guest|01055|01077/);
    }
  });

  it("counts an order that is still on the order book today", async () => {
    await plan("T2", 0);
    const record = orderRecord({ tableNumber: "9", customerName: "Today guest", items: [{ name: "Tea", quantity: 5, minor: 5_000 }],
      prices: { subtotalMinor: 5_000, serviceMinor: 0, taxMinor: 0, deliveryFeeMinor: 0, totalMinor: 5_000, currency: "EGP" } }, { lines: [{ id: "tea" }], offerIds: [] });
    const book = orderBook(env, PAGE);
    await book.guard({ table: "9", device: "today", orderId: "today-order", record });
    await book.mark("today-order", "done", "Mona");
    const sales = (await ask("/sales")).body as unknown as { days: Array<{ day: string; money: unknown }>; top: Array<{ name: string; quantity: number }> };
    expect(sales.days.at(-1)).toMatchObject({ day: dayIn(NOW, ZONE), money: { EGP: 5_000 } });
    expect(sales.top[0]).toMatchObject({ name: "Tea", quantity: 6 });
    expect((await history()).body.orders.map((one) => one.id)).toContain("today-order");
  });

  it("gives tier 3 its regular customers from 45 days, and does not say what one day or week day brought", async () => {
    await plan("T3", 0);
    const { body } = await ask("/sales/regulars");
    const list = { count: 2, locked: { pro: true }, customers: [{ ...RANA, orders: 3, money: { EGP: 3_000 } }, { ...SAMIR, orders: 3, money: { EGP: 3_000 } }] };
    expect(body).toEqual(list);
    expect((await ask(`/sales/regulars?from=${dayAt(6)}`)).body).toEqual(list);
    expect((await ask("/sales/regulars?weekday=2")).body).toEqual(list);
    expect((await ask("/sales/regulars?weekday=7")).status).toBe(400);
  });

  it("reads the database no more often than with Pro", async () => {
    const counted = async (path: string, pro: 0 | 1) => {
      await plan("T3", pro);
      let count = 0;
      const DB = new Proxy(env.DB, { get: (target, key) => {
        const value = Reflect.get(target, key) as unknown;
        if (typeof value !== "function") return value;
        if (key === "prepare") return (sql: string) => { count += 1; return target.prepare(sql); };
        return (value as (...args: unknown[]) => unknown).bind(target);
      } });
      expect((await app.request(base + path, { headers }, { ...env, DB })).status).toBe(200);
      return count;
    };
    for (const path of ["/history", "/sales", "/sales/regulars"]) {
      const full = await counted(path, 1);
      expect(full).toBeGreaterThan(0);
      expect(await counted(path, 0), path).toBeLessThanOrEqual(full);
    }
  });
});

describe("with Pro", () => {
  it("shows the 44 day old order and the 100 day old money the moment Pro is turned on, and hides them when it is off", async () => {
    await plan("T2", 0);
    expectNothingOld((await history()).text);
    expectNothingOld((await ask("/sales?all=1")).text);
    await plan("T2", 1);
    const { body, text } = await history();
    expect(body.keptDays).toBe(45);
    expect(body.locked).toBeUndefined();
    expect(body.orders.map((one) => one.id)).toEqual(expect.arrayContaining(["own-6", "own-7", "own-44"]));
    expect(text).toContain(guest(44).phone);
    // past 45 days only the money and the counts are read, on any plan
    for (const age of [46, 100]) {
      expect(text).not.toContain(guest(age).phone);
      expect(body.days).toContainEqual(expect.objectContaining({ day: dayAt(age), money: { EGP: own(age).minor } }));
    }
    const sales = (await ask("/sales?all=1")).body as unknown as SalesAnswer & { since: string; menu: unknown[] };
    expect(sales.since).toBe(dayAt(100));
    expect(sales.menu).toEqual([]);
    expect(sales.days.find((day) => day.day === dayAt(100))).toMatchObject({ confirmed: 1, sales: { total: { EGP: own(100).minor } }, items: [[own(100).item, 1, own(100).minor, expect.anything(), expect.anything()]] });
    await plan("T2", 0);
    expectNothingOld((await history()).text);
    expectNothingOld((await ask("/sales?all=1")).text);
  });

  it("names past guests in the advice on tier 3 only", async () => {
    await plan("T3", 1);
    const full = await ask("/sales/advice");
    expect(full.body.stopped).toEqual([expect.objectContaining({ ...SAMIR, orders: 3 })]);
    expect(full.body.once).toMatchObject({ people: 3, list: expect.arrayContaining([expect.objectContaining(guest(44))]) });
    await plan("T2", 1);
    const { body, text } = await ask("/sales/advice");
    expect(body).toEqual({ ...full.body, stopped: [], once: { people: 0, money: {}, list: [] }, locked: { guests: { requiredTier: 3 } } });
    expect(text).not.toMatch(/Guest aged|Rana|Samir|01055|01077/);
  });

  it("keeps the regular customers' start day and week day", async () => {
    await plan("T3", 1);
    expect((await ask("/sales/regulars")).body).toMatchObject({ count: 2 });
    expect((await ask(`/sales/regulars?from=${dayAt(7)}`)).body).toEqual({ count: 0, customers: [] });
  });
});

describe("the 3 items that sold most", () => {
  const sales = { total: { EGP: 1 }, unpriced: 2 } as unknown as DaySales;
  const day = (name: string, items: DayItem[], money: DaySales | null = sales) =>
    ({ day: name, orders: 9, confirmed: 5, cancelled: 3, ignored: 1, byHour: [1], confirmSeconds: 60, sales: money, items });
  const item = (name: string, quantity: number, minor: number, extra?: { id?: string; meal?: 1; members?: string[] }): DayItem => [name, quantity, minor, { 9: quantity }, { money: {}, ...extra }];
  const menu: Array<[string, string, string]> = [["latte", "Latte", "لاتيه"], ["cake", "Cake", "كيك"], ["tea", "Tea", "شاي"]];

  it("adds up a renamed item, an item with no id and a meal offer over the days, under their Arabic names", () => {
    const answer = shortSales({ today: "2026-12-30", hour: 17, days: [
      day("2026-12-29", [item("Old latte", 2, 200, { id: "latte" }), item("Latte + Cake", 4, 900, { meal: 1, members: ["latte", "cake"] }), item("Water", 1, 10)]),
      day("2026-12-30", [item("Latte", 3, 330, { id: "latte" }), item("Latte", 1, 100), item("Tea", 2, 50, { id: "tea" })]),
    ] }, menu);
    expect(answer.top).toEqual([
      { name: "Latte", ar: "لاتيه", quantity: 6, minor: 630 },
      { name: "Latte + Cake", ar: "لاتيه + كيك", quantity: 4, minor: 900 },
      { name: "Tea", ar: "شاي", quantity: 2, minor: 50 },
    ]);
    // no hours, lost orders, fourth item or menu
    expect(answer.days).toEqual([{ day: "2026-12-29", confirmed: 5, money: { EGP: 1 }, unpriced: 2 }, { day: "2026-12-30", confirmed: 5, money: { EGP: 1 }, unpriced: 2 }]);
    expect(Object.keys(answer).sort()).toEqual(["days", "locked", "today", "top"]);
  });

  it("counts the orders of a day saved before money was, as orders with no price", () => {
    expect(shortSales({ today: "2026-12-30", hour: 17, days: [day("2026-12-29", [], null)] }, menu))
      .toEqual({ today: "2026-12-30", days: [{ day: "2026-12-29", confirmed: 5, money: {}, unpriced: 5 }], top: [], locked: { pro: true } });
  });
});
