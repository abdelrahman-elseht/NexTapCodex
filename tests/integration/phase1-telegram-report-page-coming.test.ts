import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { setProductSoldOut } from "../../workers/phase1-foundation/src/domain/catalog-sold-out";
import { orderBook, type OrderBook } from "../../workers/phase1-foundation/src/domain/order-book";
import type { OrderGift } from "../../workers/phase1-foundation/src/domain/order-book-gift";
import type { ReportPageAnswer } from "../../workers/phase1-foundation/src/domain/report-page";
import { republishLivePage } from "../../workers/phase1-foundation/src/domain/schedule-republish";
import { at, CAIRO, order, type Line } from "../fixtures/order-sales-cafe";
import { latte, mocha, questionsCafe, type QuestionsCafe } from "../fixtures/telegram-questions-cafe";
import { signedInitData } from "../fixtures/telegram-init-data";
// Covers what POST /telegram/report says of gifts used, the coming day (booked orders and what ends) and items sold out two days,
// through the whole Worker. The rest of the answer is phase1-telegram-report-page.test.ts. Every order, name and number is made up.

const TOKEN = "123456:secret-token", MINUTE = 60_000, NAME = "Mona Guest", PHONE = "01012345678";
const GIFT = { offers: ["Gift: Latte"], offerIds: ["loyalty-gift"], offerMinors: [7_500], total: 8_000 };

describe("Telegram report page: gifts, the coming day and sold-out items", () => {
  let cafe: QuestionsCafe, env: Env, logged: string[], orders: number;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: at(28, 12) });
    cafe = await questionsCafe(); env = cafe.env;
    env.TELEGRAM_BOT_TOKEN = TOKEN;
    logged = []; orders = 0;
    vi.spyOn(console, "error").mockImplementation((...line: unknown[]) => { logged.push(line.join()); });
  });
  afterEach(async () => { vi.restoreAllMocks(); vi.useRealTimers(); await cafe.miniflare.dispose(); });

  const open = async (when: number, on = env) => {
    vi.setSystemTime(when);
    const body = JSON.stringify({ initData: signedInitData(TOKEN, { at: when, user: JSON.stringify({ id: 555, first_name: "Owner" }) }) });
    const response = await app.request("/telegram/report", { method: "POST", headers: { "content-type": "application/json", "content-length": String(body.length) }, body }, on);
    expect(response.status).toBe(200);
    const text = await response.text();
    for (const secret of [NAME, PHONE, "Mona"]) expect(text).not.toContain(secret);
    return JSON.parse(text) as ReportPageAnswer;
  };
  const book = () => orderBook(env, "np") as unknown as OrderBook;
  /** An order of a named guest, waiting; with `due`, booked for then. */
  const place = async (when: number, lines: Line[], more: { extra?: Parameters<typeof order>[1]; due?: number; gift?: OrderGift } = {}) => {
    const id = `coming-${orders += 1}`, start = (more.due ?? 0) - 15 * MINUTE;
    expect((await book().guard({ table: more.due ? `P:${orders}` : `t${orders}`, device: id, orderId: id, now: when, timeZone: CAIRO, limits: { tableWaitingMax: 9, phoneGapMinutes: 0 },
      record: order(lines, { customerName: NAME, phone: PHONE, ...more.extra }), ...(more.due ? { later: { due: more.due, start, remind: start } } : {}), ...(more.gift ? { gift: more.gift } : {}) })).ok).toBe(true);
    return id;
  };
  const confirm = async (id: string, when: number) => { await book().mark(id, "done", "Mona", when + MINUTE); return id; };

  it("counts the gifts of confirmed orders, the same from the rows and after the nightly save", async () => {
    const when = at(30, 13), sell = async (extra: Parameters<typeof order>[1], gift?: OrderGift) => confirm(await place(when, [latte(), mocha()], { extra, ...(gift ? { gift } : {}) }), when);
    await sell(GIFT);
    // a shared cart: two gifts and an offer of the café on one order
    await sell({ offers: ["Gift: Latte", "Gift: Mocha", "Ten"], offerIds: ["loyalty-gift", "loyalty-gift", "ten"], offerMinors: [7_500, 1_000, 500], total: 6_500 });
    await sell({ offers: ["Ten"], offerIds: ["ten"], offerMinors: [1_550], total: 13_950 });
    // gone by the confirm: staff charged without it
    const lost = await sell(GIFT, { c: "card", g: "gift", u: 0, m: 7_500, n: ["Latte", "لاتيه"], x: { prices: { subtotal: 15_500, service: 0, tax: 0, delivery: 0, total: 15_500, currency: "EGP" } } });
    await book().settleGift(lost, "lost");
    await place(when, [latte(), mocha()], { extra: GIFT });
    await book().cancel(await place(when, [latte(), mocha()], { extra: GIFT }), when + MINUTE);
    await confirm(await place(at(29, 13), [latte()]), at(29, 13));
    const used = { orders: 2, offMinor: 16_000, currency: "EGP" }, days = async (now: number) => (await open(now)).times.days;
    const live = await days(at(30, 17));
    expect(live.map(({ day, gifts }) => [day, gifts])).toEqual([["2026-12-29", undefined], ["2026-12-30", used]]);
    expect(live[0]).not.toHaveProperty("gifts");
    await book().nightly(env.DB, at(31, 0, 15));
    await env.DB.prepare("DELETE FROM order_book").run();
    expect((await days(at(31, 0, 20))).find(({ day }) => day === "2026-12-30")?.gifts).toEqual(used);
  });

  it("has the booked orders of the coming day: today's before noon, tomorrow's from noon on", async () => {
    const when = at(30, 9);
    await place(when, [latte()], { due: at(30, 20) });
    await confirm(await place(when, [latte()], { due: at(31, 19) }), when);
    await place(when, [mocha()], { due: at(31, 14, 30) });
    await place(when, [mocha()], { due: at(31, 15), extra: { total: null } });
    await place(when, [mocha()], { due: at(32, 0) });                                                        // the day after
    await book().cancel(await place(when, [latte()], { due: at(31, 10) }), when + MINUTE);
    await book().mark(await place(when, [latte()], { due: at(31, 11) }), "ignore", "Mona", when + MINUTE);
    await book().start(await place(when, [latte()], { due: at(31, 12) }), "Mona", when + MINUTE);
    const next = async (now: number) => { const { day, booked } = (await open(now)).next; return [day, booked]; };
    expect(await next(at(30, 11, 59))).toEqual(["2026-12-30", { orders: 1, money: { EGP: 7_500 }, first: 20 }]);
    const coming = ["2026-12-31", { orders: 3, money: { EGP: 15_500 }, first: 14 }];
    expect(await next(at(30, 12))).toEqual(coming);
    expect(await next(at(31, 0, 10))).toEqual(coming);
    expect(await next(at(32, 12))).toEqual(["2027-01-02", null]);
  });

  it("lists what has its last day on the coming day, in both languages", async () => {
    await cafe.setPublished("$.catalog.categories", [{ id: "menu", title: { ar: "المنيو" } }]);
    await cafe.setPublished("$.catalog.products[0].categoryIds", ["menu"]);
    const menu = (id: string, name: object, to: string) => ({ id, name, hours: [[0, 0]], only: true, from: "2026-12-01", to });
    await cafe.setPublished("$.catalog.menuTimes", [menu("a", { ar: "رمضان", en: "Ramadan" }, "2026-12-31"), menu("b", { ar: "الشتا" }, "2026-12-31"), menu("c", { ar: "لسه" }, "2027-01-01")]);
    const deal = { id: "d1", kind: "order_off", on: true, pct: 10, to: "2026-12-31" };
    await cafe.setPublished("$.profile.orderDeals", [deal, { ...deal, id: "d2", name: "عرض الشتا", i18n: { en: { name: "Winter offer" } } }, { ...deal, id: "d3", to: "2026-12-30" }, { ...deal, id: "off", on: false }]);
    const iso = (when: number) => new Date(when).toISOString();
    await env.DB.prepare(`INSERT INTO page_schedules (id,page_id,schedule_kind,state,timezone,starts_at_utc,ends_at_utc,draft_json,published_json,created_at,updated_at) VALUES ('s','np','offer','active','Africa/Cairo',?,?,'{}',?,'now','now')`)
      .bind(iso(at(20, 9)), iso(at(31, 9)), JSON.stringify({ productIds: ["latte"], discount: { type: "percent", value: 20 } })).run();
    await cafe.setPublished("$.scheduleEffects", [{ id: "s", endsAtUtc: iso(at(31, 9)) }]);
    const item = { kind: "offer", en: "Latte", ar: "لاتيه" };
    const rest = [{ kind: "offer", en: "Discount 10%", ar: "خصم 10% على الطلب" }, { kind: "offer", en: "Winter offer", ar: "عرض الشتا: خصم 10% على الطلب" }];
    const menus = [{ kind: "menu", en: "Ramadan", ar: "رمضان" }, { kind: "menu", en: "الشتا", ar: "الشتا" }];
    expect((await open(at(30, 11))).next).toEqual({ day: "2026-12-30", booked: null, ending: [rest[0]] });
    for (const when of [at(30, 12), at(31, 8)]) expect((await open(when)).next).toEqual({ day: "2026-12-31", booked: null, ending: [...rest, item, ...menus] });
    // it ended at 9 this morning
    expect((await open(at(31, 10))).next.ending).toEqual([...rest, ...menus]);
  });

  it("names the items sold out two days running, of today and yesterday, and only ones guests see", async () => {
    let change = 0;
    const mark = async (when: number, productId: string) => {
      vi.setSystemTime(when);
      await setProductSoldOut(env.DB, { businessId: "nb", pageId: "np", productId, soldOut: true, now: new Date(when) });
      expect(await republishLivePage(env, { businessId: "nb", pageId: "np", actorId: "oi", idempotencyKey: `mark-${change += 1}` }, "sold-out-republish")).not.toBeNull();
    };
    await mark(at(28, 13), "latte");
    await mark(at(29, 12), "latte");
    await mark(at(29, 13), "mocha");
    await mark(at(30, 12), "mocha");
    await mark(at(30, 13), "croissant");
    expect((await open(at(30, 14))).soldOut).toEqual({ "2026-12-30": ["mocha"], "2026-12-29": ["latte"] });
    expect((await open(at(31, 10))).soldOut).toEqual({ "2026-12-31": [], "2026-12-30": ["mocha"] });
    await cafe.setPublished("$.catalog.products[1].visible", false);
    expect((await open(at(30, 14))).soldOut).toEqual({ "2026-12-30": [], "2026-12-29": ["latte"] });
  });

  it("answers nothing for a café with none of them, and with the rest when one of these reads fails", async () => {
    await confirm(await place(at(30, 9), [latte()]), at(30, 9));
    const nothing = { next: { day: "2026-12-31", booked: null, ending: [] }, soldOut: { "2026-12-30": [], "2026-12-29": [] } };
    const whole = await open(at(30, 14));
    expect(whole).toMatchObject(nothing);
    expect([whole.times.days[0]!.gifts, logged]).toEqual([undefined, []]);
    const DB = new Proxy(env.DB, { get: (db, name) => {
      const value = Reflect.get(db, name) as unknown;
      if (name === "prepare") return (sql: string) => { if (/catalog_sold_out|page_schedules|due_at/.test(sql)) throw new Error(`${PHONE} no such table`); return db.prepare(sql); };
      return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(db) : value;
    } });
    expect(await open(at(30, 14), { ...env, DB } as Env)).toEqual(whole);
    expect(logged.map((line) => JSON.parse(line) as unknown).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))).toEqual(["booked", "ending", "sold_out", "sold_out"].map((part) => ({ code: "report_part_not_read", part })));
  });
});
