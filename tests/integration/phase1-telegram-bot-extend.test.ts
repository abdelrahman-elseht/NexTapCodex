import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { extendText } from "../../workers/phase1-foundation/src/bot/extend-texts";
import type { BotPerson } from "../../workers/phase1-foundation/src/bot/links";
import { saveNotice } from "../../workers/phase1-foundation/src/bot/notices";
import { publishPageNow, queuePublisher } from "../../workers/phase1-foundation/src/bot/publish-queue";
import { specialText } from "../../workers/phase1-foundation/src/bot/special-menu-texts";
import { botText } from "../../workers/phase1-foundation/src/bot/texts";
import { BOT_PUBLISH_CRON } from "../../workers/phase1-foundation/src/cron-schedules";
import { getCatalog, saveCatalog } from "../../workers/phase1-foundation/src/domain/catalog";
import { USUAL } from "../../workers/phase1-foundation/src/domain/menu-times";
import { dealIsLive, type OrderDeal } from "../../workers/phase1-foundation/src/domain/order-deals";
import { listSchedules, publishSchedule, saveScheduleDraft } from "../../workers/phase1-foundation/src/domain/schedules";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { processScheduledWork } from "../../workers/phase1-foundation/src/scheduled-work";
import { at, CAIRO } from "../fixtures/order-sales-cafe";
import { questionsCafe, type QuestionsCafe } from "../fixtures/telegram-questions-cafe";
// Covers the "extend" buttons of the alert "ends tomorrow", from the cron's own message to the published page: a checkout offer, an item offer
// and a special menu, each made longer and undone; what a late or second press says; and the refusals. 30 December 2026 is a Wednesday, and
// day 32 is 1 January.

const { yes, no, undo } = botText.buttons, { ways, way } = extendText;
const SCOPE = { businessId: "nb", pageId: "np" }, DEAL = "خصم 10% على الطلب", iso = (when: number) => new Date(when).toISOString();
const EMPTY = "UPDATE page_sections SET content_json=json_set(content_json,'$.orderDeals',json('[]')),published_content_json=json_set(published_content_json,'$.orderDeals',json('[]')) WHERE page_id='np' AND section_kind='profile-view'";
const week = way(ways.week, "7/1"), month = way(ways.month, "31/1");

describe("Telegram bot, making longer what ends tomorrow", () => {
  let cafe: QuestionsCafe, env: Env, say: QuestionsCafe["say"], press: QuestionsCafe["press"], last: QuestionsCafe["last"];
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: at(20, 9) });
    cafe = await questionsCafe(); env = cafe.env; ({ say, press, last } = cafe);
    cafe.state.publisher = queuePublisher(env, () => new Date());
    env.TELEGRAM_BOT_TOKEN = "123456:secret-token";
    env.TELEGRAM_API = { fetch: async (_url: string, init?: RequestInit) => {
      const { text, reply_markup } = JSON.parse(String(init?.body)) as { text: string; reply_markup?: { inline_keyboard: Array<Array<{ text: string; callback_data: string }>> } };
      cafe.sent.push({ text, ...(reply_markup ? { buttons: reply_markup.inline_keyboard.map((row) => row.map((button) => ({ text: button.text, callbackData: button.callback_data }))) } : {}) });
      return Response.json({ ok: true, result: {} });
    } } as unknown as NonNullable<Env["TELEGRAM_API"]>;
    await saveNotice(env.DB, { businessId: "nb", kind: "offer_ending", settings: { enabled: true, minute: 0, weekdays: 127 }, timeZone: CAIRO, now: new Date(at(30, 12)) });
    await env.DB.prepare(EMPTY).run();
    const menu = (await getCatalog(env.DB, SCOPE))!;
    await saveCatalog(env.DB, { ...SCOPE, expectedRevision: menu.revision, updatedAt: iso(Date.now()), categories: [{ id: "menu", title: { ar: "المنيو" } }], menuTimes: [{ id: "winter", name: { ar: "الشتا" }, hours: [[240, 240]], only: true, from: "2026-12-15", to: "2026-12-31" }],
      products: menu.products.map((product) => ({ ...product, categoryIds: ["menu"], times: product.id === "mocha" ? [USUAL, "winter"] : null })) });
    expect((await publishPageNow(env, { ...SCOPE, actorId: "oi", now: new Date() })).status).toBe("published");
  });
  afterEach(async () => { vi.useRealTimers(); expect([cafe.decisionCalls.length, cafe.state.textCalls]).toEqual([0, 0]); await cafe.miniflare.dispose(); });

  const buttons = () => cafe.sent.at(-1)!.buttons?.flat().map((button) => button.text) ?? [];
  const makeDeal = async () => { vi.setSystemTime(at(28, 12)); await say("خصم 10% على الاوردر لحد 31/12"); await press(yes); };
  /** An item offer as the owner app makes it, on the page. */
  async function makeOffer(id: string, starts: number, ends: number, item = "latte") {
    const scope = { ...SCOPE, actorId: "oi", id };
    await saveScheduleDraft(env.DB, { ...scope, kind: "offer", expectedRevision: 0, expectedGeneration: 0, timezone: CAIRO, allDay: false, startsAtUtc: iso(starts), endsAtUtc: iso(ends), updatedAt: iso(Date.now()), idempotencyKey: `s-${id}`,
      draft: { productIds: [item], discount: { type: "percent", value: 20 } } });
    await publishSchedule(env.DB, { ...scope, expectedRevision: 1, expectedGeneration: 1, operationId: `p-${id}`, publishedAt: iso(Date.now()), idempotencyKey: `p-${id}` });
    expect((await cafe.state.publisher!.republishLive({ ...SCOPE, actor: { identityId: "oi" } } as BotPerson, id)).status).toBe("published");
  }
  /** The cron's message on the evening before; its text and buttons are then the last sent. */
  const alert = async () => { vi.setSystemTime(at(30, 18)); await processScheduledWork(env, at(30, 18), BOT_PUBLISH_CRON); const sent = cafe.sent.at(-1)!; expect(sent.text).toContain("⏳ بيخلص بكرة"); return sent; };
  const again = async (message: QuestionsCafe["sent"][number], label: string) => { cafe.sent.push(message); await press(label); };
  const published = async <T>(path: string) => JSON.parse((await env.DB.prepare(`SELECT json_extract(pp.snapshot_json,?) AS value FROM business_pages p JOIN page_publications pp ON pp.id=p.published_publication_id WHERE p.id='np'`).bind(path).first<{ value: string }>())!.value) as T;
  const deals = async () => {
    const row = (await env.DB.prepare("SELECT json_extract(content_json,'$.orderDeals') AS draft, json_extract(published_content_json,'$.orderDeals') AS live FROM page_sections WHERE page_id='np' AND section_kind='profile-view'").first<{ draft: string; live: string }>())!;
    return { draft: JSON.parse(row.draft) as OrderDeal[], live: JSON.parse(row.live) as OrderDeal[] };
  };
  const offer = async (id = "off1") => (await listSchedules(env.DB, SCOPE)).find((row) => row.id === id)!;
  const shownEnd = async (id = "off1") => (await published<Array<{ id: string; endsAtUtc: string }>>("$.scheduleEffects")).find((effect) => effect.id === id)?.endsAtUtc;
  const menuEnd = async () => (await getCatalog(env.DB, SCOPE))!.menuTimes!.find((time) => time.id === "winter")!.to;

  it("has one button for each thing that ends, each within Telegram's 64 bytes", async () => {
    vi.setSystemTime(at(22, 12));
    await makeOffer("off1", at(22, 12), at(31, 17));
    await makeDeal();
    const { text, buttons: rows } = await alert();
    expect(text.split("\n").slice(1)).toEqual([`• ${DEAL}: آخر يوم بكرة`, "• عرض \"لاتيه\": بكرة الساعة 5 م", "• منيو خاص \"الشتا\": آخر يوم بكرة"]);
    expect(rows!.map((row) => row.map((button) => button.text))).toEqual([[`⏩ مدّد: ${DEAL}`], ["⏩ مدّد: لاتيه"], ["⏩ مدّد: الشتا"]]);
    for (const { callbackData } of rows!.flat()) expect(callbackData).toMatch(/^e:[dom]:[a-z0-9]{7}:20261231$/);
  });

  it("extends a checkout offer after a yes, once, and Undo puts the last day back", async () => {
    await makeDeal();
    const message = await alert(), button = `⏩ مدّد: ${DEAL}`, before = await deals();
    await press(button);
    expect([last(), buttons()]).toEqual([extendText.howLong(DEAL, "31/12"), [week, month, ways.none, no]]);
    // pressed again: it is asked already
    const asked = cafe.sent.length, question = cafe.sent.at(-1)!;
    await again(message, button);
    expect(cafe.sent).toHaveLength(asked + 1);
    await again(question, week);
    expect(last()).toBe(`${DEAL}\nكان آخر يوم 31/12، وهيبقى 7/1/2027.\nأمدّد؟`);
    expect(await deals()).toEqual(before);
    const confirm = cafe.sent.at(-1)!;
    await press(yes);
    expect(last()).toBe(extendText.done(DEAL, "7/1/2027"));
    const done = cafe.sent.at(-1)!, { draft, live } = await deals();
    expect(live).toEqual([{ ...before.live[0]!, to: "2027-01-07" }]);
    expect(draft).toEqual(live);
    expect([at(38, 23), at(39, 1)].map((when) => dealIsLive(live[0]!, new Date(when), CAIRO))).toEqual([true, false]);
    expect((await published<OrderDeal[]>("$.profile.orderDeals"))[0]!.to).toBe("2027-01-07");
    await again(confirm, yes);
    await again(message, button);
    expect(last()).toBe(extendText.already(DEAL, "7/1/2027"));
    expect(await deals()).toEqual({ draft, live });
    await again(done, undo);
    expect(last()).toBe(extendText.undone("31/12"));
    expect(await deals()).toEqual(before);
    await again(done, undo);
    expect(last()).toBe(botText.undoNothing);
  });

  it("lets a checkout offer go on with no end, and leaves alone one changed since", async () => {
    await makeDeal();
    const message = await alert(), button = `⏩ مدّد: ${DEAL}`;
    await press(button); await press(ways.none); await press(yes);
    expect(last()).toBe(extendText.done(DEAL, null));
    const { live, draft } = await deals();
    expect([live[0]!.to, draft[0]!.to]).toEqual([undefined, undefined]);
    const done = cafe.sent.at(-1)!;
    await env.DB.prepare("UPDATE page_sections SET content_json=json_set(content_json,'$.orderDeals[0].pct',15) WHERE page_id='np' AND section_kind='profile-view'").run();
    await again(done, undo);
    expect(last()).toBe(extendText.changedSince);
    await again(message, button);
    expect(last()).toBe(extendText.already(DEAL, null));
  });

  it("answers a press days later: ended, switched off, gone, and an end set while it asked", async () => {
    await makeDeal();
    const message = await alert(), button = `⏩ مدّد: ${DEAL}`, before = await deals();
    await press(button); await press(month);
    expect(last()).toContain("وهيبقى 31/1/2027");
    await env.DB.prepare("UPDATE page_sections SET content_json=json_set(content_json,'$.orderDeals[0].to','2027-01-02'),published_content_json=json_set(published_content_json,'$.orderDeals[0].to','2027-01-02') WHERE page_id='np' AND section_kind='profile-view'").run();
    await press(yes);
    expect(last()).toBe(extendText.already(DEAL, "2/1/2027"));
    await env.DB.prepare("UPDATE page_sections SET content_json=json_set(content_json,'$.orderDeals[0].to','2026-12-31'),published_content_json=json_set(published_content_json,'$.orderDeals[0].to','2026-12-31') WHERE page_id='np' AND section_kind='profile-view'").run();
    vi.setSystemTime(at(34, 12));
    await again(message, button);
    expect(last()).toBe(extendText.ended(DEAL, "31/12/2026"));
    vi.setSystemTime(at(31, 12));
    await say("وقف العرض"); await press(yes);
    await again(message, button);
    expect(last()).toBe(extendText.gone);
    await env.DB.prepare(EMPTY).run();
    await again(message, button);
    expect(last()).toBe(extendText.gone);
    expect((await deals()).live).not.toEqual(before.live);
  });

  it("extends an item offer on the page at the same hour, and Undo ends it when it did", async () => {
    await makeOffer("off1", at(20, 9), at(31, 17));
    const message = await alert(), button = "⏩ مدّد: لاتيه";
    expect(await shownEnd()).toBe(iso(at(31, 17)));
    await press(button);
    expect([last(), buttons()]).toEqual([extendText.howLong("عرض \"لاتيه\"", "31/12 الساعة 5 م"), [week, month, no]]);
    await press(week);
    expect(last()).toBe("عرض \"لاتيه\"\nكان آخر يوم 31/12 الساعة 5 م، وهيبقى 7/1/2027 الساعة 5 م.\nأمدّد؟");
    const before = await offer();
    await press(yes);
    const done = cafe.sent.at(-1)!;
    expect(done.text).toBe(extendText.done("عرض \"لاتيه\"", "7/1/2027 الساعة 5 م"));
    expect([await offer(), await shownEnd()]).toMatchObject([{ state: "active", endsAtUtc: iso(at(38, 17)), published: before.published, startsAtUtc: before.startsAtUtc }, iso(at(38, 17))]);
    await again(message, button);
    expect(last()).toBe(extendText.already("عرض \"لاتيه\"", "7/1/2027 الساعة 5 م"));
    await again(done, undo);
    expect(last()).toBe(extendText.undone("31/12 الساعة 5 م"));
    expect([(await offer()).endsAtUtc, await shownEnd()]).toEqual([iso(at(31, 17)), iso(at(31, 17))]);
    // the scheduler still ends it
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM page_schedule_work w JOIN page_schedules s ON s.id=w.schedule_id AND s.generation=w.generation WHERE w.transition='end' AND w.due_at_utc=?").bind(iso(at(31, 17))).first<{ n: number }>())!.n).toBe(1);
  });

  it("refuses an item offer that would meet another, has an edit waiting, or is not this person's to change, and leaves it as it was", async () => {
    await makeOffer("off1", at(20, 9), at(32, 0));
    await makeOffer("off2", at(35, 9), at(36, 9));
    const message = await alert(), button = "⏩ مدّد: لاتيه";
    await press(button); await press(week);
    expect(last()).toContain("كان آخر يوم 31/12، وهيبقى 7/1/2027.");
    await press(yes);
    expect(last()).toBe(extendText.overlap);
    expect([(await offer()).endsAtUtc, await shownEnd()]).toEqual([iso(at(32, 0)), iso(at(32, 0))]);
    await env.DB.prepare("UPDATE page_schedules SET draft_json=json_set(draft_json,'$.discount.value',30) WHERE id='off1'").run();
    await again(message, button);
    expect(last()).toBe(extendText.unpublished);
    await env.DB.prepare("UPDATE owner_memberships SET membership_kind='staff' WHERE id='om'").run();
    await again(message, button);
    expect(last()).toBe(botText.notAllowed);
  });

  it("extends a special menu in its own confirmation, and Undo puts its dates back", async () => {
    const message = await alert(), button = "⏩ مدّد: الشتا";
    await press(button);
    expect(last()).toBe(extendText.howLong("منيو خاص \"الشتا\"", "31/12"));
    await press(week);
    expect(last()).toContain("تعديل \"الشتا\"");
    expect(last()).toMatch(/• الأيام: كانت من .*31 ديسمبر 2026، وهتبقى من .*7 يناير 2027/);
    expect(await menuEnd()).toBe("2026-12-31");
    await press(yes);
    const done = cafe.sent.at(-1)!;
    expect([done.text.includes(specialText.changed("الشتا")), await menuEnd()]).toEqual([true, "2027-01-07"]);
    await again(message, button);
    expect(last()).toBe(extendText.already("منيو خاص \"الشتا\"", "7/1/2027"));
    await again(done, undo);
    expect(await menuEnd()).toBe("2026-12-31");
    await again(message, button); await press(ways.none); await press(yes);
    expect(await menuEnd()).toBeUndefined();
  });
});
