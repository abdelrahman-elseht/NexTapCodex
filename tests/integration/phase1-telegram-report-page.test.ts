import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { closeLink } from "../../workers/phase1-foundation/src/bot/links";
import type { ReportPage } from "../../workers/phase1-foundation/src/bot/report-page";
import { orderBook } from "../../workers/phase1-foundation/src/domain/order-book";
import { suggest } from "../../apps/owner/order-history/advice";
import type { AdviceAnswer } from "../../apps/owner/order-history/advice/types";
import { summarise, type SalesData } from "../../apps/owner/order-history/sales";
import { at, CAIRO, order, type Line } from "../fixtures/order-sales-cafe";
import { latte, mocha, questionsCafe, type QuestionsCafe } from "../fixtures/telegram-questions-cafe";
import { signedInitData } from "../fixtures/telegram-init-data";
// Covers POST /telegram/report through the whole Worker: who is answered, the Sales page's own figures, late orders, the
// advice with nobody in it, the days it takes, and what one opening reads. Every order, name, number and token is made up.

const TOKEN = "123456:secret-token", NOW = at(31, 0, 10), MINUTE = 60_000;
const NAME = "Mona Guest", PHONE = "01012345678";

describe("Telegram report page", () => {
  let cafe: QuestionsCafe, env: Env, logged: string[], orders: number;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(at(28, 12));
    cafe = await questionsCafe();
    env = cafe.env;
    env.TELEGRAM_BOT_TOKEN = TOKEN;
    logged = []; orders = 0;
    for (const level of ["error", "warn", "log", "info"] as const) vi.spyOn(console, level).mockImplementation((...line: unknown[]) => { logged.push(JSON.stringify(line)); });
    vi.setSystemTime(NOW);
  });
  afterEach(async () => {
    vi.restoreAllMocks(); vi.useRealTimers();
    expect(logged.join()).not.toMatch(/secret-token|auth_date|hash=/);
    await cafe.miniflare.dispose();
  });

  const post = (body: unknown, on = env) => {
    const text = typeof body === "string" ? body : JSON.stringify(body);
    return app.request("/telegram/report", { method: "POST", headers: { "content-type": "application/json", "content-length": String(new TextEncoder().encode(text).length) }, body: text }, on);
  };
  const good = (token = TOKEN, user = 555, when = NOW) => signedInitData(token, { at: when, user: JSON.stringify({ id: user, first_name: "Owner" }) });
  const report = async (day?: string) => {
    const response = await post({ initData: good(), ...(day ? { day } : {}) });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("set-cookie")).toBeNull();
    return await response.json() as ReportPage;
  };
  const refused = async (response: Response) => {
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "forbidden" });
    expect(response.headers.get("cache-control")).toBe("no-store");
  };
  /** An order of a named guest, confirmed after `wait` minutes, cancelled by the guest, or left waiting. */
  const place = async (when: number, lines: Line[], answer: number | "cancel" | "wait" = 1, phone = PHONE) => {
    const book = orderBook(env, "np"), id = `page-order-${orders += 1}`;
    expect((await book.guard({ table: `t${orders}`, device: id, orderId: id, now: when, timeZone: CAIRO, limits: { tableWaitingMax: 9, phoneGapMinutes: 0 },
      record: order(lines, { customerName: NAME, phone, note: "ring the bell" }) })).ok).toBe(true);
    if (answer === "cancel") await book.cancel(id, when + MINUTE);
    else if (answer !== "wait") await book.mark(id, "done", "Mona", when + answer * MINUTE);
  };
  const ownerGet = async (path: string) => {
    await env.DB.batch(["owner_business_grant_state (business_id,revision,updated_at) VALUES ('nb',3,'now')", "owner_service_settings (business_id,enabled,grant_revision,updated_at) VALUES ('nb',1,1,'now')",
      "owner_page_assignment_state (page_id,revision,updated_at) VALUES ('np',1,'now')", "owner_page_module_assignments (page_id,module_id,assigned,revision,updated_at) VALUES ('np','profile',1,1,'now')"]
      .map((row) => env.DB.prepare(`INSERT OR REPLACE INTO ${row}`)));
    const response = await app.request(`/owner/businesses/nb/pages/np/pager/${path}`, { headers: { "x-local-test-owner": "owner-subject", "x-local-test-owner-email": "owner@example.test",
      "x-owner-grant-revision": "3", "x-owner-service-revision": "1", "x-owner-assignment-revision": "1", "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0" } }, env);
    expect(response.status).toBe(200);
    return response.json();
  };

  it("answers the Sales page's own figures for the day that ended, the week before, lost and late orders", async () => {
    await place(at(23, 10), [latte()]);
    await place(at(30, 9), [latte(2)], 5);          // 5 minutes exactly is not late
    await place(at(30, 21), [mocha()], 6);
    await place(at(30, 21, 30), [mocha()], 20);
    await place(at(30, 22), [latte()], "cancel");
    await place(at(30, 23), [mocha()], "wait");
    const page = await report();
    expect(page.day).toBe("2026-12-30");
    expect(page.sales).toEqual(await ownerGet("sales"));
    const sum = summarise(page.sales.days.filter((day) => day.day === page.day) as SalesData["days"], page.sales.today);
    expect([sum.orders, sum.money, sum.lost]).toEqual([3, { EGP: 31_000 }, { cancelled: { orders: 1, money: { EGP: 7_500 } }, waiting: { orders: 1, money: { EGP: 8_000 } } }]);
    expect([page.week?.now.money, page.week?.was.money, page.week?.hour, page.week?.change]).toEqual([{ EGP: 31_000 }, { EGP: 7_500 }, null, 313]);
    expect([page.late?.orders, page.late?.confirmed, page.late?.byHour.flatMap((count, hour) => count ? [[hour, count]] : [])]).toEqual([2, 3, [[21, 2]]]);
    expect(page.hours.busy[0]).toMatchObject({ hour: 21 });
    expect(page.hours.quiet).not.toContain(21);
  });

  it("gives the app's suggestions the same advice as the Sales page, with no name or phone anywhere", async () => {
    // a regular who stopped, one who came once, enough days for every suggestion
    for (const day of [1, 2, 3]) await place(at(day, 12), [latte()]);
    await place(at(4, 12), [mocha()], 1, "01099999999");
    for (let n = 0; n < 4; n += 1) await place(at(28, 14, n), [latte()], "wait", "01088888888");
    const page = await report(), own = await ownerGet("sales/advice") as AdviceAnswer;
    expect([own.stopped.length, own.once.list.length, own.waiting.list.length]).toEqual([1, 1, 4]);
    const list = (advice: AdviceAnswer) => suggest({ advice, data: page.sales as SalesData, currency: "EGP", locale: "ar", age: 40, itemName: (item) => item.name, skipped: new Set() });
    expect(list(page.advice as AdviceAnswer)).toEqual(list(own));
    expect(list(own).list.map((each) => each.id)).toEqual(expect.arrayContaining(["stopped", "once", "waiting"]));
    const text = JSON.stringify(page);
    for (const private_ of [NAME, "Mona", "ring the bell", PHONE, "01099999999", "01088888888"]) expect(text).not.toContain(private_);
  });

  it("refuses everyone else with the same plain answer", async () => {
    await refused(await post({ initData: good().replace("555", "556") }));
    await refused(await post({ initData: good(TOKEN, 555, NOW - 61 * MINUTE) }));
    await refused(await post({ initData: good("999:other-token") }));
    await refused(await post({ initData: good(TOKEN, 777) }));
    for (const body of ["", "{", "null", { day: "2026-12-30" }, { initData: 5 }, { initData: good(), day: 5 }, { initData: good(), more: "x".repeat(7_000) }]) await refused(await post(body));
    await refused(await app.request("/telegram/report", { method: "POST", body: JSON.stringify({ initData: good() }) }, env));   // no length given
    await refused(await post({ initData: good() }, { ...env, TELEGRAM_BOT_TOKEN: undefined } as unknown as Env));
    expect((await post({ initData: good() })).status).toBe(200);
  });

  it.each<[string, () => Promise<unknown>]>([
    ["the link was closed", () => closeLink(env.DB, { businessId: "nb", actorId: "oi", reason: "owner_revoked", now: new Date() })],
    ["the membership ended", () => env.DB.prepare("UPDATE owner_memberships SET active=0 WHERE id='om'").run()],
    ["the page's permission was taken away", () => env.DB.prepare("UPDATE owner_page_module_assignments SET assigned=0 WHERE page_id='np' AND module_id='profile'").run()],
    ["the plan has no bot any more", () => env.DB.prepare("UPDATE businesses SET plan_pro=0 WHERE id='nb'").run()],
  ])("refuses when %s", async (_name, take) => {
    expect((await post({ initData: good() })).status).toBe(200);
    await take();
    await refused(await post({ initData: good() }));
  });

  it("takes the kept days and today, and opens on the last report's day", async () => {
    await place(at(31, 0, 5), [latte()]);
    const today = await report("2026-12-31");
    expect([today.day, today.week, today.late?.confirmed]).toEqual(["2026-12-31", null, 1]);
    const oldest = await report("2026-11-17");
    expect([oldest.day, oldest.late]).toEqual(["2026-11-17", { orders: 0, confirmed: 0, byHour: new Array(24).fill(0) }]);
    for (const day of ["2026-11-16", "2027-01-01", "2026-02-30", "2026-12-45", "yesterday", ""]) await refused(await post({ initData: good(), day }));
    await env.DB.prepare("INSERT OR REPLACE INTO telegram_notices (business_id,kind,last_day,updated_at) VALUES ('nb','daily_report','2026-12-28','now')").run();
    expect((await report()).day).toBe("2026-12-28");
    await env.DB.prepare("UPDATE telegram_notices SET last_day='2026-12-01'").run();
    expect((await report()).day).toBe("2026-12-30");
  });

  it("does not guess late orders for a day whose full orders are not there", async () => {
    await env.DB.prepare("INSERT INTO page_order_days (page_id,day,orders,confirmed,cancelled,ignored,blocked,dine_in,delivery,pickup,stamped,by_hour,items_json,updated_at) VALUES ('np','2026-12-29',2,2,0,0,0,2,0,0,0,'[]','[]','now')").run();
    expect((await report("2026-12-29")).late).toBeNull();
  });

  it("asks the limiter by the signed person, and not before the signature is good", async () => {
    const keys: string[] = [], limited = { ...env, PAGER_IP_LIMITER: { limit: async ({ key }: { key: string }) => { keys.push(key); return { success: false }; } } } as unknown as Env;
    await refused(await post({ initData: good("999:other-token") }, limited));
    expect(keys).toEqual([]);
    expect((await post({ initData: good() }, limited)).status).toBe(429);
    expect(keys).toEqual(["tgreport:555"]);
  });

  it("reads little and writes nothing", async () => {
    await place(at(30, 9), [latte()]);
    const asked: string[] = [], DB = new Proxy(env.DB, { get: (db, name) => {
      const value = Reflect.get(db, name) as unknown;
      if (name === "prepare") return (sql: string) => { asked.push(sql); return db.prepare(sql); };
      return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(db) : value;
    } });
    expect((await post({ initData: good() }, { ...env, DB } as Env)).status).toBe(200);
    // without the page's object the order book is a D1 table: live, its one read is the one object call
    const book = asked.filter((sql) => /FROM order_book /.test(sql)), d1 = asked.filter((sql) => !/order_book/.test(sql));
    expect(book).toHaveLength(1);
    expect(d1.filter((sql) => !/^\s*SELECT/i.test(sql))).toEqual([]);
    expect(d1).toHaveLength(11);
  });
});
