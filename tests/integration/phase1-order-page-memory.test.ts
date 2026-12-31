// What a Worker isolate remembers for guest orders and order checks (domain/order-page-memory.ts): an order from a warm memory answers
// exactly as from a cold one after every change that can happen to a page, the snapshot is not opened while its publication is the
// live one, a found slug is not read again, and the memory stays inside its bounds. Real D1 with every migration.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { pageOfSlug } from "../../workers/phase1-foundation/src/domain/pager-order-guard";
import { forgetOrderPages, HELD_CHARS_MAX, HELD_PAGE_CHARS_MAX, HELD_PAGES_MAX, heldSnapshot, holdSnapshot, rememberedPage, REMEMBERED_SLUGS_MAX, rememberPage,
  type SnapshotValues } from "../../workers/phase1-foundation/src/domain/order-page-memory";
import { GiftShop, json, type Json } from "../fixtures/loyalty-gift-shop";

let shop: GiftShop;
let statements: string[] = [];
let first: string;
let versions = 1;
let table = 0;

const live = () => shop.DB.prepare("SELECT published_publication_id AS id FROM business_pages WHERE id='branch-a'").first<string>("id");
const point = (id: string) => shop.DB.prepare("UPDATE business_pages SET published_publication_id=? WHERE id='branch-a'").bind(id).run();
/** A publish as D1 sees one: the live snapshot with a change, as a new publication that becomes the live one. */
async function publish(change: (snapshot: Json) => void) {
  const snapshot = JSON.parse((await shop.DB.prepare("SELECT snapshot_json AS s FROM page_publications WHERE id=?").bind(await live()).first<string>("s"))!) as Json;
  change(snapshot);
  const version = ++versions, id = `pub-a-${version}`;
  await shop.DB.prepare(`INSERT INTO page_publications (id,page_id,business_id,version,snapshot_json,manifest_json,html_key,html_sha256,html_bytes,verified_at,created_at)
    VALUES (?1,'branch-a','gift-business',?2,?3,'{}',?1,?4,0,'now','now')`).bind(id, version, JSON.stringify(snapshot), "a".repeat(64)).run();
  await point(id);
}
const latte = (snapshot: Json) => snapshot.catalog.products.find((product: Json) => product.id === "latte-a") as Json;

const KINDS = {
  priced: { items: [{ id: "latte-a", name: "Latte", quantity: 1 }] },
  named: { items: [{ name: "Latte", quantity: 1 }] },
  offers: { items: [{ name: "Latte", quantity: 1 }], offers: ["free"] },
} as const;
/** The guest's answer and what staff were given, without the ids that differ on every order. */
async function order(kind: keyof typeof KINDS = "priced", slug = "branch-a") {
  const response = await shop.guest(`pager/${slug}`, { idempotencyKey: crypto.randomUUID(), tableNumber: String(++table), customerName: "Sara", ...KINDS[kind] });
  const body = await json(response), { orderId, ...said } = body;
  const record = orderId ? await shop.DB.prepare("SELECT record FROM order_book WHERE id=?").bind(orderId).first<string>("record") : null;
  const sale = record ? (JSON.parse(record) as Json).s as Json : {} as Json;
  delete sale.table;
  return { status: response.status, body: said, staff: sale };
}
/** The order with what was held before the change, then with nothing held: both must say the same. */
async function sameAsCold(kind: keyof typeof KINDS = "priced", slug = "branch-a") {
  const warm = await order(kind, slug);
  forgetOrderPages();
  expect(await order(kind, slug)).toEqual(warm);
  return warm;
}

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-12T15:00:00+02:00"));
  shop = await GiftShop.open("order-page-memory");
  const { prepare, batch } = shop.DB;
  shop.env.DB = new Proxy(shop.DB, { get: (db, name) => name === "prepare" ? (sql: string) => { statements.push(sql); return prepare.call(db, sql); } : name === "batch" ? batch.bind(db)
    : typeof db[name as never] === "function" ? (db[name as never] as () => unknown).bind(db) : db[name as never] });
  first = (await live())!;
  const snapshot = JSON.parse((await shop.DB.prepare("SELECT snapshot_json AS s FROM page_publications WHERE id=?").bind(first).first<string>("s"))!) as Json;
  snapshot.profile.orderDeals = [{ id: "free", kind: "buy_get", on: true, buy: 1, get: 1, productIds: ["latte-a"] }];
  snapshot.profile.orderPlan = { on: 1, tz: "Africa/Cairo", m: {} };   // a page that follows order times, so stops apply
  await shop.DB.prepare("UPDATE page_publications SET snapshot_json=? WHERE id=?").bind(JSON.stringify(snapshot), first).run();
});
afterAll(async () => { vi.useRealTimers(); await shop?.close(); });
beforeEach(async () => {
  await point(first);
  await shop.DB.prepare("UPDATE business_pages SET availability_state='available' WHERE id='branch-a'").run();
  await shop.DB.prepare("UPDATE businesses SET plan_tier='T3'").run();
  forgetOrderPages();
  expect((await order()).status).toBe(202);   // the memory is warm, as on a busy isolate
});

describe("an order from a warm memory", () => {
  it("follows a new price, sold out and back, and a hidden item on the very next order", async () => {
    await publish((snapshot) => { latte(snapshot).priceMinor = 6000; });
    expect(await sameAsCold()).toMatchObject({ status: 202, body: { totals: { subtotalMinor: 6000 } } });
    await publish((snapshot) => { latte(snapshot).soldOutUntilUtc = "2027-01-13T02:00:00.000Z"; });
    expect(await sameAsCold()).toMatchObject({ staff: { items: [{ x: "sold_out" }] } });
    await publish((snapshot) => { delete latte(snapshot).soldOutUntilUtc; });
    expect((await sameAsCold()).body.lines).toEqual([expect.not.objectContaining({ problem: expect.anything() })]);
    await publish((snapshot) => { latte(snapshot).visible = false; });
    expect(await sameAsCold()).toMatchObject({ staff: { items: [{ x: "gone" }] } });
  });

  it("follows changed menu times, and a tier that has none without forgetting them", async () => {
    const times = (snapshot: Json) => { snapshot.catalog.menuTimes = [{ id: "b", name: { en: "Breakfast" }, hours: [[480, 720]] }]; latte(snapshot).times = ["b"]; };
    await publish(times);
    for (const kind of ["priced", "named"] as const) expect(await sameAsCold(kind)).toMatchObject({ status: 429, body: { reason: "off_time" } });
    // below tier 3 everything is served all day; the same held publication refuses again when the tier is back
    await shop.DB.prepare("UPDATE businesses SET plan_tier='T2'").run();
    expect((await sameAsCold()).status).toBe(202);
    await shop.DB.prepare("UPDATE businesses SET plan_tier='T3'").run();
    expect((await sameAsCold()).status).toBe(429);
    await shop.DB.prepare("UPDATE businesses SET plan_tier='T1'").run();
    expect(await sameAsCold()).toMatchObject({ status: 403, body: { error: "feature_not_entitled" } });
    await publish((snapshot) => { snapshot.catalog.menuTimes[0].hours = [[480, 1200]]; });
    await shop.DB.prepare("UPDATE businesses SET plan_tier='T3'").run();
    expect((await sameAsCold()).status).toBe(202);
  });

  it("follows stopped orders, an unavailable or unpublished page, and a rollback", async () => {
    expect((await shop.staff("branch-a/order-stops", { action: "stop", type: "dine_in", duration: "until_on" }, "PUT")).status).toBe(200);
    expect((await sameAsCold()).status).toBe(429);
    expect((await shop.staff("branch-a/order-stops", { action: "resume", type: "dine_in" }, "PUT")).status).toBe(200);
    expect((await sameAsCold()).status).toBe(202);
    await publish((snapshot) => { latte(snapshot).priceMinor = 7000; });
    expect(await sameAsCold()).toMatchObject({ body: { totals: { subtotalMinor: 7000 } } });
    await point(first);
    expect(await sameAsCold()).toMatchObject({ body: { totals: { subtotalMinor: 5000 } } });
    await shop.DB.prepare("UPDATE business_pages SET availability_state='unavailable' WHERE id='branch-a'").run();
    expect((await sameAsCold()).status).toBe(404);
    await shop.DB.prepare("UPDATE business_pages SET availability_state='available',published_publication_id=NULL WHERE id='branch-a'").run();
    expect((await sameAsCold()).status).toBe(404);
  });

  it("answers the old and the new address of a renamed page", async () => {
    await shop.DB.batch([shop.DB.prepare("UPDATE slug_registry SET kind='alias' WHERE slug='branch-a'"),
      shop.DB.prepare("INSERT OR IGNORE INTO slug_registry(slug,page_id,kind,created_at) VALUES ('branch-new','branch-a','canonical','now')")]);
    const old = await sameAsCold();
    expect(old.status).toBe(202);
    expect(await sameAsCold("priced", "branch-new")).toEqual(old);
  });

  it("serves every kind of order from whichever kind came first", async () => {
    const cold = async (kind: keyof typeof KINDS) => { forgetOrderPages(); return order(kind); };
    const expected = { named: await cold("named"), priced: await cold("priced"), offers: await cold("offers") };
    expect(expected.offers.staff.offers).toEqual(["Buy 1 get 1 free"]);
    expect(expected.named.staff).not.toHaveProperty("offers");
    for (const firstKind of ["named", "priced", "offers"] as const) {
      await cold(firstKind);
      for (const kind of ["named", "priced", "offers"] as const) expect(await order(kind), `${firstKind} then ${kind}`).toEqual(expected[kind]);
    }
  });

  it("does not open the snapshot while the held publication is the live one", async () => {
    const whole = (await shop.DB.prepare("SELECT snapshot_json AS s FROM page_publications WHERE id=?").bind(first).first<string>("s"))!;
    // no publish ever does this: it makes any read of the snapshot's json an error
    await shop.DB.prepare("UPDATE page_publications SET snapshot_json='not json' WHERE id=?").bind(first).run();
    try {
      for (const kind of ["priced", "named", "offers"] as const) expect((await order(kind)).status).toBe(202);
      forgetOrderPages();
      vi.spyOn(console, "error").mockImplementation(() => {});
      expect((await order()).status).toBe(500);
    } finally {
      vi.mocked(console.error).mockRestore?.();
      await shop.DB.prepare("UPDATE page_publications SET snapshot_json=? WHERE id=?").bind(whole, first).run();
    }
  });
});

describe("order checks", () => {
  it("reads a found slug once and an unknown one every time", async () => {
    const reads = () => statements.filter((sql) => sql.includes("FROM slug_registry")).length;
    const status = () => shop.guest("pager/branch-a/status", { orderId: crypto.randomUUID() });
    forgetOrderPages();
    statements = [];
    for (let n = 0; n < 3; n += 1) expect((await status()).status).toBe(404);   // an order the book does not have
    expect(reads()).toBe(1);
    statements = [];
    expect(await pageOfSlug(shop.env.DB, "nobody")).toBeNull();
    await shop.DB.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('nobody','branch-b','alias','now')").run();
    expect(await pageOfSlug(shop.env.DB, "nobody")).toBe("branch-b");
    expect(reads()).toBe(2);
  });
});

describe("the memory's bounds", () => {
  const values = (pricing: string): SnapshotValues => ({ pricing, menuTimes: null, orderPlan: null, orderRemote: null, shownLanguage: null, presetId: null, deals: null });
  const slugs = (count: number) => Array.from({ length: count }, (_, n) => `s${n}`);
  const held = (count: number) => slugs(count).filter((slug) => heldSnapshot(slug)).length;
  beforeEach(() => forgetOrderPages());
  it("holds a number of pages, the newest among them, and no page that is too large", () => {
    for (const slug of slugs(HELD_PAGES_MAX + 10)) holdSnapshot(slug, "p", values("[]"));
    expect(held(HELD_PAGES_MAX + 10)).toBe(HELD_PAGES_MAX);
    const newest = `s${HELD_PAGES_MAX + 9}`;
    expect(heldSnapshot(newest)?.publicationId).toBe("p");
    holdSnapshot(newest, "q", values("x".repeat(HELD_PAGE_CHARS_MAX)));
    expect(heldSnapshot(newest)).toBeUndefined();   // its earlier publication is let go too
  });
  it("holds a total size", () => {
    const each = HELD_PAGE_CHARS_MAX - 100, fit = Math.floor(HELD_CHARS_MAX / each);
    for (const slug of slugs(fit + 5)) holdSnapshot(slug, "p", values("x".repeat(each)));
    expect(held(fit + 5)).toBe(fit);
  });
  it("still serves a fair share from memory when more pages than fit order in turn", () => {
    const pricing = "x".repeat(HELD_CHARS_MAX / 100), pages = slugs(125);   // about 100 fit
    let served = 0;
    for (let round = 0; round < 3; round += 1) {
      for (const slug of pages) {
        if (heldSnapshot(slug)) served += 1;
        else holdSnapshot(slug, "p", values(pricing));
      }
    }
    // the first round finds nothing; dropping the oldest instead would find nothing in the other two either
    expect(served).toBeGreaterThan(pages.length * 2 * 0.3);
  });
  it("remembers a number of slugs", () => {
    for (const slug of slugs(REMEMBERED_SLUGS_MAX + 10)) rememberPage(slug, "page");
    expect(slugs(REMEMBERED_SLUGS_MAX + 10).filter((slug) => rememberedPage(slug)).length).toBe(REMEMBERED_SLUGS_MAX);
  });
});
