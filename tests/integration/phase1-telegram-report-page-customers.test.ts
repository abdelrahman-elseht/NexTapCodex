// Covers the customers in the answer of POST /telegram/report: who came back, the page's stamps and gifts by day, the cards one stamp from a gift,
// no name or number in it, no stamp card, and a part that cannot be read. Every order, name, number and token is made up.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { stampCard, undoStamp } from "../../workers/phase1-foundation/src/domain/loyalty";
import { cardsNearGift } from "../../workers/phase1-foundation/src/domain/loyalty-report";
import { redeemReward } from "../../workers/phase1-foundation/src/domain/loyalty-redeem";
import { orderBook } from "../../workers/phase1-foundation/src/domain/order-book";
import type { ReportPageAnswer } from "../../workers/phase1-foundation/src/domain/report-page";
import { at, CAIRO, order } from "../fixtures/order-sales-cafe";
import { latte, questionsCafe, type QuestionsCafe } from "../fixtures/telegram-questions-cafe";
import { signedInitData } from "../fixtures/telegram-init-data";

const TOKEN = "123456:secret-token", NOW = at(31, 0, 10), DAY = "2026-12-30", NAME = "Mona Guest", MONA = "01012345678", SARA = "01099999999";

describe("the customers of the Telegram report page", () => {
  let cafe: QuestionsCafe, env: Env, orders: number, logged: string[];
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(at(28, 12));
    cafe = await questionsCafe();
    env = cafe.env; env.TELEGRAM_BOT_TOKEN = TOKEN; orders = 0; logged = [];
    vi.spyOn(console, "error").mockImplementation((line: unknown) => { logged.push(String(line)); });
    vi.setSystemTime(NOW);
  });
  afterEach(async () => { vi.restoreAllMocks(); vi.useRealTimers(); await cafe.miniflare.dispose(); });

  const text = async (on = env) => {
    const body = JSON.stringify({ initData: signedInitData(TOKEN, { at: NOW, user: JSON.stringify({ id: 555, first_name: "Owner" }) }) });
    const response = await app.request("/telegram/report", { method: "POST", headers: { "content-type": "application/json", "content-length": String(body.length) }, body }, on);
    expect(response.status).toBe(200);
    return response.text();
  };
  const customers = async (on = env) => (JSON.parse(await text(on)) as ReportPageAnswer).customers!;
  const place = async (when: number, phone: string | undefined, done = true) => {
    const book = orderBook(env, "np"), id = `page-order-${orders += 1}`;
    expect((await book.guard({ table: `t${orders}`, device: id, orderId: id, now: when, timeZone: CAIRO, limits: { tableWaitingMax: 9, phoneGapMinutes: 0 },
      record: order([latte()], { customerName: NAME, ...(phone ? { phone } : {}) }) })).ok).toBe(true);
    if (done) await book.mark(id, "done", "Mona", when + 60_000);
  };
  const program = (enabled = 1, needed = 3) => env.DB.prepare(`INSERT OR REPLACE INTO loyalty_programs (business_id,enabled,stamps_needed,reward_en,reward_ar,cooldown_minutes,updated_at)
    VALUES ('nb',?,?,'Free latte','لاتيه مجاني',0,'now')`).bind(enabled, needed).run();
  const key = (n: number) => String(n).padStart(64, "0"), actor = { businessId: "nb", pageId: "np", cashierId: null, cashierName: "Mona" };
  let given = 0;
  const stamp = (card: number, when: number) => stampCard(env.DB, actor, { key: key(card), last3: "678", firstName: NAME, idempotencyKey: `stamp-number-${given += 1}` }, new Date(when));

  it("counts who came back, with no name or phone anywhere in the answer", async () => {
    await place(at(20, 12), MONA);
    await place(at(30, 9), MONA);
    await place(at(30, 10), SARA);
    await place(at(30, 11), undefined);
    await place(at(30, 12), "01088888888", false);
    const raw = await text(), { counts, stamps } = (JSON.parse(raw) as ReportPageAnswer).customers!;
    expect(counts[DAY]).toEqual({ left: 2, back: 1, second: 1, more: 0, money: { EGP: 7_500 }, looked: 44 });
    expect([counts["7"]!.back, counts["30"]!.money]).toEqual([1, { EGP: 15_000 }]);
    expect(stamps).toEqual({ on: false });
    expect(raw).not.toMatch(/1012345|1099999|1088888|Mona/);
  });

  it("counts this page's stamps and gifts by day, without those taken back, and the cards one stamp away", async () => {
    await program();
    for (const when of [at(29, 10), at(30, 10), at(30, 11)]) await stamp(1, when);
    await redeemReward(env.DB, actor, { key: key(1), expectedRewardsRedeemed: 0, idempotencyKey: "counter-gift-1" }, new Date(at(30, 12)), (() => orderBook(env, "np")) as never);
    await stamp(2, at(30, 13));
    await stamp(2, at(30, 14));
    const wrong = await stamp(3, at(30, 15));
    await undoStamp(env.DB, "nb", key(3), wrong.eventId, new Date(at(30, 15, 1)));
    // another page of the business, and a day before the 30
    await env.DB.prepare("INSERT INTO loyalty_daily (business_id,local_day,page_id,cashier_name,stamps,rewards) VALUES ('nb','2026-12-30','other','Mona',9,9),('nb','2026-12-01','np','Mona',9,9)").run();
    expect((await customers()).stamps).toEqual({ on: true, days: { "2026-12-29": [1, 0], [DAY]: [4, 1] }, near: 1 });
    await program(0);
    expect((await customers()).stamps).toEqual({ on: false });
  });

  it("knows a card one stamp away by its own number, and by the number that stamp moves it to", async () => {
    await program(1, 5);
    const card = (n: number, stamps: number, target: number | null) => env.DB.prepare("INSERT INTO loyalty_cards (id,business_id,phone_key,phone_last3,stamps,stamps_target,created_at,updated_at) VALUES (?,'nb',?,'678',?,?,'now','now')")
      .bind(`card-${n}`, key(n), stamps, target).run();
    // near: 4 of 5, a gift ready and 4 of 5 more, 6 of 8 when 5 are now enough; not near: 3 of 5, 2 of 3 when 5 are now needed, a full card
    for (const [n, stamps, target] of [[1, 4, 5], [2, 9, null], [3, 6, 8], [4, 3, 5], [5, 2, 3], [6, 5, 5]] as const) await card(n, stamps, target);
    expect(await cardsNearGift(env.DB, "nb")).toBe(3);
    // with more cards than it may read there is no count
    expect([await cardsNearGift(env.DB, "nb", 6), await cardsNearGift(env.DB, "nb", 5)]).toEqual([3, null]);
    // and that is what the next stamp does
    const gained = [];
    for (const n of [1, 2, 3, 4, 5, 6]) { const before = [0, 1, 0, 0, 0, 1][n - 1]!; gained.push((await stamp(n, at(30, 16))).card.rewardsReady - before); }
    expect(gained).toEqual([1, 1, 1, 0, 0, 0]);
  });

  it.each([["loyalty_daily", { on: true, near: 0 }], ["loyalty_cards", { on: true, days: {} }], ["SELECT enabled FROM loyalty_programs", undefined]])("answers the rest when %s cannot be read", async (broken, left) => {
    await program();
    await place(at(30, 9), MONA);
    const DB = new Proxy(env.DB, { get: (db, name) => {
      const value = Reflect.get(db, name) as unknown;
      if (name === "prepare") return (sql: string) => { if (sql.includes(broken)) throw new Error("no such thing"); return db.prepare(sql); };
      return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(db) : value;
    } });
    const found = await customers({ ...env, DB } as Env);
    expect(found.stamps).toEqual(left);
    expect(found.counts[DAY]!.left).toBe(1);
    expect(logged.join()).toContain("report_part_not_read");
  });
});
