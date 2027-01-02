import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Env } from "../../workers/phase1-foundation/src/env";
import type { BotPerson } from "../../workers/phase1-foundation/src/bot/links";
import { readOfferIdeas } from "../../workers/phase1-foundation/src/bot/offer-ideas-read";
import { offerIdeasLines } from "../../workers/phase1-foundation/src/bot/offer-ideas-texts";
import { setProductSoldOut } from "../../workers/phase1-foundation/src/domain/catalog-sold-out";
import { orderBook } from "../../workers/phase1-foundation/src/domain/order-book";
import { at } from "../fixtures/order-sales-cafe";
import { latte, line, questionsCafe, type QuestionsCafe } from "../fixtures/telegram-questions-cafe";
// Covers reading what the Telegram bot suggests offers from (bot/offer-ideas-read.ts) on the real tables: confirmed orders, the
// published menu, items sold out, saved and published offers, special menus, opening hours and a page that takes no orders.

/** Thursday 31 December 2026 in Cairo; the orders are from 29 November on. */
const NOW = at(31, 12);
const PERSON = { businessId: "nb", pageId: "np", chatId: "555" } as BotPerson;
const DAY = 86_400_000;

describe("Telegram bot offer ideas, read from the saved sales", () => {
  let cafe: QuestionsCafe, env: Env;
  let asked = 0, queries = 0;
  const read = (now = NOW) => {
    asked = queries = 0;
    const db = new Proxy(env.DB, { get: (target, key) => {
      if (key === "prepare") queries += 1;
      const value = Reflect.get(target, key) as unknown;
      return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(target) : value;
    } });
    return readOfferIdeas(db, (pageId) => ({ history: () => { asked += 1; return orderBook(env, pageId).history(); } }), PERSON, new Date(now));
  };
  const kinds = async () => (await read())!.ideas.map((idea) => idea.kind === "quiet" ? "quiet" : `${idea.kind} ${idea.itemId}`);
  const saveOffer = (state: string, endsAt: string | null, ids: string[]) => env.DB.prepare(`INSERT OR REPLACE INTO page_schedules(id,page_id,schedule_kind,state,timezone,ends_at_utc,draft_json,created_at,updated_at)
    VALUES ('offer-1','np','offer',?,'Africa/Cairo',?,?,'now','now')`).bind(state, endsAt, JSON.stringify({ productIds: ids, discount: { type: "percent", value: 10 } })).run();

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    cafe = await questionsCafe();
    ({ env } = cafe);
    await cafe.setPublished("$.catalog.categories", [{ id: "all", title: { ar: "الكل" } }, { id: "feast", title: { ar: "العيد" }, times: ["feast"] }]);
    for (const index of [0, 1, 2]) await cafe.setPublished(`$.catalog.products[${index}].categoryIds`, ["all"]);
    await cafe.setPublished("$.profile.orderDeals", []);
    await cafe.setPublished("$.profile.openingWeek", { timezone: "Africa/Cairo", intervals: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMinute: 480, endMinute: 1_320, allDay: false })) });
    // 32 days: a latte alone each morning and afternoon, a latte and a mocha in the evening; almost nothing on Tuesday afternoons
    for (let ago = 32; ago >= 1; ago -= 1) {
      const noon = NOW - ago * DAY, tuesday = new Date(noon).getUTCDay() === 2;
      await cafe.sell(noon - 3 * 3_600_000, [latte()]);
      await cafe.sell(noon + 2 * 3_600_000, [tuesday ? latte() : latte(4)]);
      await cafe.sell(noon + 7 * 3_600_000, [latte(), line("Iced mocha", "mocha", 8_000)]);
      if (ago % 4 === 0) await cafe.sell(noon + 8 * 3_600_000, [latte()]);
    }
  }, 120_000);
  afterAll(async () => { vi.useRealTimers(); await cafe.miniflare.dispose(); });

  it("gives the ideas with their numbers, from one order book call and few database reads", async () => {
    const found = (await read())!;
    expect(found).toMatchObject({ currency: "EGP", today: "2026-12-31", later: [{ id: "falling", days: 24 }], ideas: [
      { kind: "quiet", weekday: 2, from: 14, to: 16, monthlyMinor: 96_400, pct: 15 },
      { kind: "together", itemId: "latte", partnerId: "mocha", aloneOrders: 67, sumMinor: 15_500, priceMinor: 13_500 },
      { kind: "unsold", itemId: "croissant", pct: 15, days: 7 }] });
    expect([asked, queries]).toEqual([1, 5]);
    expect(offerIdeasLines(found)[1]).toBe("1. يوم التلات من 2 م لـ 4 م بيبيع أقل من باقي الأيام في نفس الساعات بحوالي 964 جنيه في الشهر. خصم 15% على الطلب في الوقت ده؟");
    expect(offerIdeasLines(found)[3]).toContain("«كرواسون»");
  });

  it("leaves out an item sold out now, and has it again once it is not", async () => {
    await setProductSoldOut(env.DB, { businessId: "nb", pageId: "np", productId: "croissant", soldOut: true, now: new Date(NOW) });
    expect(await kinds()).toEqual(["quiet", "together latte"]);
    await setProductSoldOut(env.DB, { businessId: "nb", pageId: "np", productId: "croissant", soldOut: false, now: new Date(NOW) });
    expect(await kinds()).toEqual(["quiet", "together latte", "unsold croissant"]);
  });

  it("leaves out an item in a saved offer that runs, is planned or waits to be published, until it ends", async () => {
    const later = "2027-01-10T00:00:00.000Z";
    for (const state of ["draft", "scheduled", "active"]) {
      await saveOffer(state, later, ["mocha", "croissant"]);
      expect([state, await kinds()]).toEqual([state, ["quiet"]]);
    }
    for (const [state, ends] of [["active", "2026-12-30T00:00:00.000Z"], ["completed", later], ["draft", null]] as const) {
      await saveOffer(state, ends, ["mocha", "croissant"]);
      expect([state, (await kinds()).length]).toEqual([state, 3]);
    }
    await env.DB.prepare("DELETE FROM page_schedules WHERE id='offer-1'").run();
  });

  it("leaves out the hours a published checkout offer reaches or the café is closed in", async () => {
    await cafe.setPublished("$.profile.orderDeals", [{ id: "d1", kind: "order_off", on: true, pct: 10, days: [2], hours: [840, 960] }]);
    expect(await kinds()).toEqual(["together latte", "unsold croissant"]);
    await cafe.setPublished("$.profile.orderDeals", []);
    await cafe.setPublished("$.profile.openingWeek.intervals[2].startMinute", 960);
    expect(await kinds()).toEqual(["together latte", "unsold croissant"]);
    await cafe.setPublished("$.profile.openingWeek.intervals[2].startMinute", 480);
  });

  it("leaves out an item that is only on a special menu", async () => {
    await cafe.setPublished("$.catalog.menuTimes", [{ id: "feast", name: { ar: "العيد" }, hours: [[0, 0]], from: "2027-01-07", to: "2027-01-07", only: true }]);
    await cafe.setPublished("$.catalog.products[2].categoryIds", ["feast"]);
    expect(await kinds()).toEqual(["quiet", "together latte"]);
    await cafe.setPublished("$.catalog.products[2].categoryIds", ["all"]);
  });

  it("is null for the main page of a business with branches, which takes no orders", async () => {
    await env.DB.prepare(`INSERT INTO business_pages(id,business_id,page_kind,parent_page_id,title,slug,language,template_id,created_at,updated_at)
      SELECT 'branch',business_id,'branch','np','Branch','branch',language,template_id,created_at,updated_at FROM business_pages WHERE id='np'`).run();
    expect(await read()).toBeNull();
    expect(queries).toBe(1);
  });
});
