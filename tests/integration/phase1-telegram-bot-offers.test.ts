import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../../workers/phase1-foundation/src/index";
import type { ClosedAnswer } from "../../workers/phase1-foundation/src/bot/models";
import { botText, offerText } from "../../workers/phase1-foundation/src/bot/texts";
import type { OrderDeal } from "../../workers/phase1-foundation/src/domain/order-deals";
import { at } from "../fixtures/order-sales-cafe";
import { questionsCafe, staff, type QuestionsCafe } from "../fixtures/telegram-questions-cafe";
// Covers making and ending a checkout offer by message: each message form, the exact confirmation, nothing written before a
// yes, missing and doubtful parts asked, what is made in the app, one, several and no offers to end, permission, plan and
// a save made meanwhile, a failed republish, and Undo of both. The domain writes are phase1-order-deal-edit.test.ts's.

const answer = (questionId: string, ...ranked: Array<[string, number]>): ClosedAnswer => ({ questionId, ranked: ranked.map(([optionId, confidence]) => ({ optionId, confidence })) });
const normal = answer("guard", ["normal", 0.97]);
const { yes, no, undo } = botText.buttons;
const BUY_GET = { kind: "buy_get", on: true, buy: 2, get: 1, productIds: ["cappuccino"], freeIds: ["croissant"] };
const BUY_GET_LINE = "اشتري 2 كابتشينو وخد 1 كرواسون ببلاش";

describe("Telegram bot checkout offers", () => {
  let cafe: QuestionsCafe;
  let say: QuestionsCafe["say"], press: QuestionsCafe["press"], last: QuestionsCafe["last"];

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(at(30, 17));
    cafe = await questionsCafe();
    ({ say, press, last } = cafe);
    const catalog = (path: string, method: string, body: unknown) => app.request(`/admin/businesses/nb/pages/np/catalog${path}`, { method, headers: staff, body: JSON.stringify(body) }, cafe.env);
    const item = (id: string, en: string, ar: string, options: unknown[] = []) => ({ id, productCode: id, title: { en, ar }, options, priceMinor: 6_000, visible: true, priceVisible: true, categoryIds: ["menu"] });
    expect((await catalog("", "PUT", { expectedRevision: 2, categories: [{ id: "menu", title: { ar: "المنيو" } }], products: [
      item("cappuccino", "Cappuccino", "كابتشينو", [{ id: "size", title: { ar: "الحجم" }, values: ["صغير", { label: "كبير", priceMinorDelta: 1000 }] }]),
      item("croissant", "Croissant", "كرواسون"), item("latte", "Latte", "لاتيه")] })).status).toBe(200);
    expect((await catalog("/publish", "POST", { expectedRevision: 3 })).status).toBe(200);
    await setDeals([]);
    expect((await app.request("/admin/businesses/nb/pages/np/publish", { method: "POST", headers: staff,
      body: JSON.stringify({ expectedDraftRevision: 1, operationId: "menu-publish", idempotencyKey: "menu-publish" }) }, cafe.env)).status).toBeLessThan(300);
  });

  afterEach(async () => { await cafe?.miniflare.dispose(); vi.useRealTimers(); expect(cafe.state.textCalls).toBe(0); });

  /** The page's offers as the owner app would have left them, in the draft only or on the page too. */
  const setDeals = (deals: unknown[], columns = ["content_json", "published_content_json"]) => cafe.env.DB.prepare(`UPDATE page_sections SET
    ${columns.map((column) => `${column}=json_set(${column},'$.orderDeals',json(?1))`).join(",")} WHERE page_id='np' AND section_kind='profile-view'`).bind(JSON.stringify(deals)).run();
  const stored = async () => {
    const row = await cafe.env.DB.prepare("SELECT json_extract(content_json,'$.orderDeals') AS draft, json_extract(published_content_json,'$.orderDeals') AS live FROM page_sections WHERE page_id='np' AND section_kind='profile-view'")
      .first<{ draft: string; live: string }>();
    return { draft: JSON.parse(row!.draft) as OrderDeal[], live: JSON.parse(row!.live) as OrderDeal[] };
  };
  const withoutId = (deals: OrderDeal[]) => deals.map(({ id, ...deal }) => { expect(id).toBeTruthy(); return deal; });
  const buttons = () => cafe.sent.at(-1)?.buttons?.flat().map((button) => button.text) ?? [];
  const off = (id: string, pct: number): OrderDeal => ({ id, kind: "order_off", on: true, pct });

  it("makes each offer from one message after a yes, in the draft and on the page, with no model", async () => {
    const order = (pct: number, minSubtotalMinor?: number) => ({ kind: "order_off", on: true, pct, ...(minSubtotalMinor ? { minSubtotalMinor } : {}) });
    for (const [message, deal, line] of [
      ["اشتري ٢ كابتشينو وخد ١ كرواسون هدية", BUY_GET, BUY_GET_LINE],
      ["buy 2 cappuccino get 1 croissant free", BUY_GET, BUY_GET_LINE],
      ["اشتري اتنين لاتيه وخد التالت هدية", { kind: "buy_get", on: true, buy: 2, get: 1, productIds: ["latte"] }, "اشتري 2 لاتيه وخد 1 لاتيه ببلاش"],
      ["اعمل خصم ١٠٪ على الأوردر", order(10), "خصم 10% على الطلب"],
      ["خصم 10% على الاوردر لو فوق 250 جنيه", order(10, 25_000), "خصم 10% على الطلب (لأقل طلب 250 جنيه)"],
      ["10% off orders over 1,250.50", order(10, 125_050), "خصم 10% على الطلب (لأقل طلب 1,250.50 جنيه)"],
    ] as const) {
      await setDeals([]);
      await say(message);
      expect(last(), message).toContain(`${line}\n`);
      expect(await stored(), message).toEqual({ draft: [], live: [] });
      await press(yes);
      expect(last(), message).toBe(offerText.made(line));
      const { draft, live } = await stored();
      expect(withoutId(live), message).toEqual([deal]);
      expect(draft, message).toEqual(live);
    }
    expect(cafe.decisionCalls).toHaveLength(0);
    expect(cafe.state.liveRepublishes).toBe(6);
  });

  it("shows the whole offer in these words, writes nothing on no, and ignores the old buttons", async () => {
    await say("اشتري ٢ كابتشينو وخد ١ كرواسون هدية");
    expect(last()).toBe("عرض جديد:\nاشتري 2 كابتشينو وخد 1 كرواسون ببلاش\nبيتكرر في نفس الطلب كل ما العدد يكمل.\nهيشتغل على طول، كل يوم وطول اليوم، لحد ما توقفه.\nأشغّله؟");
    const shown = cafe.sent.at(-1)!;
    await press(no);
    expect(last()).toBe(botText.cancelled);
    cafe.sent.push(shown);
    await press(yes);
    expect(cafe.sent.at(-1)).toBe(shown);
    await setDeals([off("five", 5)]);
    await say("خصم 10% على الاوردر");
    expect(last()).toContain("فيه خصم تاني على الطلب: خصم 5% على الطلب");
    await say("لا");
    expect((await stored()).live).toEqual([off("five", 5)]);
    await say("خصم 5% على الاوردر");
    expect(last()).toBe(offerText.already("خصم 5% على الطلب"));
  });

  it("asks for what is missing or doubtful, with buttons or a typed answer", async () => {
    await say("خصم 15%");
    expect(buttons()).toEqual([offerText.kinds.order_off, offerText.kinds.item, offerText.kinds.other]);
    await press(offerText.kinds.order_off);
    expect(last()).toContain("خصم 15% على الطلب\nعلى أي طلب، من غير حد أدنى.");

    await say("خصم 95% على الاوردر");
    expect(last()).toBe(offerText.whichPercent(90));
    await say("٢٠");
    expect(last()).toContain("خصم 20% على الطلب\n");

    // words no item has: the model is unsure of one and sure of the other
    cafe.state.script = ({ text }) => [normal, text === "البن بلبن" ? answer("item", ["item:cappuccino", 0.5], ["item:latte", 0.4]) : answer("item", ["item:croissant", 0.95])];
    await say("اشتري البن بلبن وخد المخبوز هدية");
    expect(last()).toBe(offerText.whichBought);
    expect(buttons()).toEqual(["كابتشينو", "لاتيه"]);
    await press("كابتشينو");
    expect(last()).toBe(offerText.howManyBought("كابتشينو", 9));
    await say("12");
    expect(last()).toBe(offerText.howManyBought("كابتشينو", 9));
    await say("اتنين");
    expect(last()).toBe(offerText.howManyGiven("كرواسون", 9));
    await press("1");
    expect(last()).toContain(BUY_GET_LINE);
    expect((await stored()).live).toEqual([]);
    // a new request while a part is being asked is not taken for the answer
    await say("خصم 95% على الاوردر");
    await say("اللاتيه خلص");
    expect(last()).toContain("لاتيه خلصان النهارده");
  });

  it("says what is made in the app, and never drops a condition or a size it cannot keep", async () => {
    cafe.state.script = ({ questions }) => questions[0]!.id === "offer" ? [answer("offer", ["order_off", 0.95])] : [normal, answer("intent", ["new_offer", 0.95])];
    for (const [message, reply] of [["اعمل خصم 20% على اللاتيه", offerText.inApp.item], ["اشتري 2 لاتيه وخد 1 كرواسون هدية دليفري بس", offerText.inApp.conditions],
      ["خصم 10% على الاوردر كل جمعة لحد الساعة 7", offerText.inApp.conditions], ["اشتري 2 كابتشينو كبير وخد 1 كرواسون هدية", offerText.inApp.size],
      ["اشتري 2 لاتيه وخد 1 كرواسون بنص السعر", offerText.inApp.other]] as const) {
      await say(message);
      expect(last(), message).toBe(reply);
    }
  });

  it("drops a pending change once the owner types anything else, even when the model then fails", async () => {
    const price = () => cafe.env.DB.prepare("SELECT price_minor AS price FROM catalog_products WHERE id='latte'").first<{ price: number }>();
    const before = await price();
    cafe.state.script = () => { throw new Error("model crashed"); };
    for (const change of ["خصم 10% على الاوردر", "سعر اللاتيه 65"]) {
      for (const refusal of ["خلاص لا", "no thanks"]) {
        await say(change);
        await say(refusal);
        expect(last(), refusal).toBe(botText.cancelled);
      }
      expect(cafe.decisionCalls, change).toHaveLength(0);
      await say(change);
      const shown = cafe.sent.at(-1)!;
      expect(buttons(), change).toEqual([yes, no]);
      // longer than a refusal: a request of its own, so it reaches the model
      await expect(say("مش عايز الكابتشينو في المنيو")).rejects.toThrow("model crashed");
      expect(cafe.decisionCalls.splice(0), change).toHaveLength(1);
      expect(cafe.sent.at(-1), change).toBe(shown);
      await press(yes);
      expect(cafe.sent.at(-1), change).toBe(shown);
      expect(await stored(), change).toEqual({ draft: [], live: [] });
      expect(await price(), change).toEqual(before);
    }
  });

  it("does not take a question about an offer for a new one", async () => {
    cafe.state.script = ({ questions }) => questions.some(({ id }) => id === "intent") ? [normal, answer("intent", ["analytics", 0.95])] : [answer("report", ["one_item", 0.95]), answer("period", ["none", 0.95])];
    for (const message of ["بعنا كام من عرض اشتري 2 كابتشينو وخد 1 كرواسون", "هو خصم 10% على الاوردر شغال؟"]) {
      await say(message);
      expect(last(), message).not.toContain(offerText.startIt);
    }
    await say("ايه العروض الشغالة");
    expect(last()).not.toContain(offerText.startIt);
  });

  it("ends the one running offer after a yes, lets the owner pick among several, and says so when there is none", async () => {
    await say("وقف العرض");
    expect(last()).toBe(offerText.noneToEnd);
    const coffee = { id: "coffee", ...BUY_GET } as OrderDeal;
    await setDeals([coffee, { ...off("old", 50), on: false }]);
    await say("end the offer");
    expect(last()).toBe("أوقف العرض ده؟\nاشتري 2 كابتشينو وخد 1 كرواسون ببلاش\nالطلبات الجديدة هتتحسب من غيره.");
    expect((await stored()).live[0]!.on).toBe(true);
    await press(yes);
    expect(last()).toBe(offerText.ended(BUY_GET_LINE));
    expect((await stored()).live[0]).toEqual({ ...coffee, on: false });

    await setDeals([coffee, off("ten", 10)]);
    await say("وقف العرض");
    expect(buttons()).toEqual([BUY_GET_LINE, "خصم 10% على الطلب"]);
    await press("خصم 10% على الطلب");
    await press(yes);
    expect((await stored()).draft.map(({ on }) => on)).toEqual([true, false]);

    // an offer on one item runs from the schedule, which the bot cannot end
    await setDeals([]);
    await cafe.setPublished("$.profile.liveOffers", { products: { latte: { discount: { type: "percent", value: 20 }, endsAtUtc: new Date(at(31, 17)).toISOString() } } });
    await say("وقف العرض");
    expect(last()).toBe(offerText.endInApp);
  });

  it("undoes the latest change across offers and the menu, once each, and nothing that changed since", async () => {
    await say("اعمل خصم 10% على الاوردر");
    await press(yes);
    vi.setSystemTime(at(30, 17, 1));
    await say("وقف العرض");
    await press(yes);
    const ended = cafe.sent.at(-1)!;
    vi.setSystemTime(at(30, 17, 2));
    await say("اللاتيه خلص");
    cafe.state.script = () => [normal, answer("intent", ["undo", 0.95])];
    const latest = async () => { await say("رجّع اللي فات"); return last(); };
    expect(await latest()).toContain("ورجع متاح");
    expect(await latest()).toBe(offerText.undoneEnd);
    expect((await stored()).live[0]!.on).toBe(true);
    expect(await latest()).toBe(offerText.undoneNew);
    const { draft, live } = await stored();
    expect([draft[0]!.on, live[0]!.on]).toEqual([false, false]);
    cafe.sent.push(ended);
    await press(undo);
    expect(last()).toBe(botText.undoNothing);

    await say("خصم 20% على الاوردر");
    await press(yes);
    const made = (await stored()).live.at(-1)!;
    await setDeals([{ ...made, pct: 30 }], ["content_json"]);
    const before = await stored();
    await press(undo);
    expect(last()).toBe(offerText.changedSince);
    expect(await stored()).toEqual(before);
    vi.setSystemTime(at(30, 17, 40));
    cafe.sent.pop();
    await press(undo);
    expect(last()).toBe(botText.undoExpired);
  });

  it("checks permission, the plan and a save made meanwhile at the moment of writing, and says when the page did not update", async () => {
    const ask = () => say("خصم 10% على الاوردر");
    const DB = cafe.env.DB;
    const during = (change: (sql: string) => string, batch: typeof DB.batch = (statements) => DB.batch(statements)) => { cafe.env.DB = { prepare: (sql: string) => DB.prepare(change(sql)), batch } as unknown as typeof DB; };
    await ask();
    // the plan loses its offers after the message was let in, once the permission check before the write has begun
    let writing = false;
    during((sql) => { writing ||= sql.includes("AS page_grant_revision"); return writing ? sql.replace("SELECT plan_tier FROM businesses", "SELECT 'T1' AS plan_tier FROM businesses") : sql; });
    await press(yes);
    expect(last()).toBe(offerText.notInPlan);
    cafe.env.DB = DB;
    await ask();
    during((sql) => sql, async (statements) => { await DB.prepare("UPDATE business_pages SET draft_revision=draft_revision+1 WHERE id='np'").run(); return DB.batch(statements); });
    await press(yes);
    expect(last()).toBe(botText.changedMeanwhile);
    cafe.env.DB = DB;
    expect(await stored()).toEqual({ draft: [], live: [] });

    cafe.state.live = { status: "failed", code: "snapshot_failed" };
    await ask();
    await press(yes);
    expect(last()).toBe(`${offerText.made("خصم 10% على الطلب")} ${botText.savedNotLive}`);
    await say("وقف العرض");
    const before = await stored();
    await DB.prepare("UPDATE owner_memberships SET membership_kind='staff' WHERE id='om'").run();
    await press(yes);
    expect(last()).toBe(botText.notAllowed);
    expect(await stored()).toEqual(before);
  });
});
