import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogProduct } from "../../apps/owner/screens/catalog/catalog-model";
import { NO_OFFER, draftFromChoice } from "../../apps/owner/screens/live-editor/editors/offer-fields";
import { draftFor, formFor, withItems } from "../../apps/owner/screens/live-editor/editors/offer-draft";
import type { ActionContext } from "../../workers/phase1-foundation/src/bot/chat";
import { findBotPerson, type BotPerson } from "../../workers/phase1-foundation/src/bot/links";
import { queuePublisher } from "../../workers/phase1-foundation/src/bot/publish-queue";
import { botText } from "../../workers/phase1-foundation/src/bot/texts";
import { checkTimedOffer, type NewTimedOffer } from "../../workers/phase1-foundation/src/bot/timed-offer-check";
import { timedOfferText as words } from "../../workers/phase1-foundation/src/bot/timed-offer-texts";
import { endTimedOffer, makeTimedOffer } from "../../workers/phase1-foundation/src/bot/timed-offer-write";
import { endsAtOf, readTimedOffers, timedOfferLine } from "../../workers/phase1-foundation/src/bot/timed-offers";
import { undoBotChange } from "../../workers/phase1-foundation/src/bot/undo";
import { SCHEDULE_CATALOG_CRON } from "../../workers/phase1-foundation/src/cron-schedules";
import { PRICING_PATHS, priceOrder, pricingSource } from "../../workers/phase1-foundation/src/domain/order-pricing";
import app from "../../workers/phase1-foundation/src/index";
import { processScheduledWork } from "../../workers/phase1-foundation/src/scheduled-work";
import { CAIRO, at } from "../fixtures/order-sales-cafe";
import { questionsCafe, staff, type QuestionsCafe } from "../fixtures/telegram-questions-cafe";
// Covers offers on one item and meals made from the bot's functions: what guests pay on the published page during and after one, the stored draft
// against the owner app's own forms, every refusal before a write, a planned start, ending, both Undos, and the app changing things in between.

const product = (id: string, ar: string, en: string | undefined, priceMinor: number | null, extra: Record<string, unknown> = {}) => ({ id, productCode: id, title: { ar, ...(en ? { en } : {}) }, options: [] as unknown[],
  priceMinor, visible: true, priceVisible: true, categoryIds: ["mains"], ...extra });
const required = (id: string) => Array.from({ length: 5 }, (_, index) => ({ id: `${id}${index}`, title: { ar: `اختيار ${id}${index}` }, required: true, values: ["أ", "ب"] }));
const MENU = [
  product("cap", "كابتشينو", "Cappuccino", 6000, { options: [{ id: "size", title: { ar: "الحجم" }, values: ["صغير", { label: "كبير", priceMinorDelta: 1000 }] }] }),
  product("mocha", "موكا", "Mocha", 8000), product("croissant", "كرواسون", "Croissant", 4000), product("cheese", "تشيز كيك بالتوت البري الطازة", "Cheesecake with fresh berries", 9000),
  product("hidden", "مخفي", "Hidden", 5000, { visible: false }), product("loose", "من غير قسم", "Loose", 5000, { categoryIds: [] }), product("free", "من غير سعر", "No price", null),
  product("box", "بوكس", "Box", 7000, { options: required("x") }), product("tray", "صينية", "Tray", 7000, { options: required("y") }),
];
const END = "2027-01-08T21:59:00.000Z", PAGE = "/admin/businesses/nb/pages/np";

describe("Telegram bot offers on items and meals", () => {
  let cafe: QuestionsCafe, env: QuestionsCafe["env"], person: BotPerson, sends = 0;
  const ctx = () => ({ db: env.DB, person, now: new Date(), publisher: queuePublisher(env, () => new Date()), models: {},
    telegram: { sendMessage: async (_chat: string, text: string, buttons?: QuestionsCafe["sent"][number]["buttons"]) => { cafe.sent.push({ text, ...(buttons ? { buttons } : {}) }); } } }) as unknown as ActionContext;
  const last = () => cafe.sent.at(-1)!.text;
  const offer = (itemIds: string[], type: "percent" | "price", value: number, when: Partial<NewTimedOffer> = {}): NewTimedOffer => ({ itemIds, discount: { type, value }, startsAtUtc: new Date().toISOString(), endsAtUtc: END, ...when });
  const make = async (given: NewTimedOffer) => makeTimedOffer(ctx(), given, (await checkTimedOffer(ctx(), given)).print);
  const undoButton = () => cafe.sent.filter((each) => each.buttons).at(-1)!.buttons![0]![0]!.callbackData.slice(2);
  const cron = () => processScheduledWork(env, Date.now(), SCHEDULE_CATALOG_CRON);
  const rows = async () => (await env.DB.prepare("SELECT id, state, draft_json, starts_at_utc, ends_at_utc, revision, generation FROM page_schedules ORDER BY rowid").all<{ id: string; state: string; draft_json: string; starts_at_utc: string; ends_at_utc: string; revision: number; generation: number }>()).results;
  const audits = async () => (await env.DB.prepare("SELECT operation FROM audit_events WHERE operation LIKE 'telegram.%' ORDER BY rowid").all<{ operation: string }>()).results.map((row) => row.operation);

  async function staffSend(path: string, method: string, body: unknown) {
    const response = await app.request(`${PAGE}${path}`, { method, headers: staff, body: JSON.stringify(body) }, env);
    expect(response.status, await response.clone().text()).toBeLessThan(300);
    return response.json() as Promise<{ revision: number; generation: number }>;
  }
  async function saveMenu(products: unknown[], publish = true) {
    const { revision } = (await env.DB.prepare("SELECT revision FROM page_catalogs WHERE page_id='np'").first<{ revision: number }>())!;
    await staffSend("/catalog", "PUT", { expectedRevision: revision, categories: [{ id: "mains", title: { ar: "أطباق" } }], products });
    if (publish) await queuePublisher(env, () => new Date()).publishCatalog(person, "instant");
  }
  const repriced = (id: string, priceMinor: number) => MENU.map((each) => each.id === id ? { ...each, priceMinor } : each);
  /** An offer saved in the app. */
  async function inApp(draft: unknown, id: string, existing = { revision: 0, generation: 0 }) {
    const saved = await staffSend(`/schedules/${id}`, "PUT", { kind: "offer", expectedRevision: existing.revision, expectedGeneration: existing.generation, timezone: CAIRO, allDay: false,
      startsAtUtc: new Date().toISOString(), endsAtUtc: END, draft, idempotencyKey: `send-${sends += 1}` });
    await staffSend(`/schedules/${id}/publish`, "POST", { expectedRevision: saved.revision, expectedGeneration: saved.generation, operationId: `send-${sends += 1}`, idempotencyKey: `send-${sends}` });
  }
  /** What a guest's order comes to on the page as published now. Meals are found by their place. */
  async function total(items: Array<{ id: string; quantity?: number; options?: string[] }>, when = new Date()) {
    const row = await env.DB.prepare(`SELECT json_extract(pp.snapshot_json,${PRICING_PATHS.map((path) => `'${path}'`).join(",")}) AS pricing FROM business_pages p JOIN page_publications pp ON pp.id=p.published_publication_id WHERE p.id='np'`).first<{ pricing: string }>();
    const priced = priceOrder({ ...pricingSource(row!.pricing)!, charges: null }, items.map((item) => ({ name: item.id, quantity: 1, ...item })), { mode: "dine_in", now: when, timeZone: CAIRO, language: "ar" })!;
    return priced.lines.find((line) => line.problem)?.problem ?? priced.totalMinor;
  }

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(at(30, 17));
    cafe = await questionsCafe();
    env = cafe.env;
    const found = await findBotPerson(env.DB, "555");
    if (found.status !== "active") throw new Error("no linked person");
    person = found.person;
    // the demo page comes with checkout offers of its own, which would change every total here
    for (const column of ["content_json", "published_content_json"]) await env.DB.prepare(`UPDATE page_sections SET ${column}=json_remove(${column},'$.orderDeals') WHERE page_id='np' AND section_kind='profile-view'`).run();
  });
  beforeEach(async () => {
    vi.setSystemTime(at(30, 17));
    await env.DB.batch(["page_schedule_work", "page_schedules", "audit_events", "operation_receipts"].map((table) => env.DB.prepare(`DELETE FROM ${table}`)));
    await saveMenu(MENU);
    cafe.sent.length = 0;
  });
  afterAll(async () => { vi.useRealTimers(); await cafe?.miniflare.dispose(); });

  it("makes a percent offer: the right totals during it, its choices at their own price, and the full price after its end", async () => {
    const given = offer(["cap"], "percent", 20), check = await checkTimedOffer(ctx(), given);
    expect(check.refusals).toEqual([]);
    expect(check.line).toBe("كابتشينو بـ 48 جنيه بدل 60 (خصم 20%) لحد الجمعة 8/1 الساعة 11:59 م");
    expect(check.warnings).toEqual([{ code: "choices", line: words.warned.choices(["كابتشينو"]) }]);
    expect([await rows(), await total([{ id: "cap" }])]).toEqual([[], 6000]);
    await makeTimedOffer(ctx(), given, check.print);
    expect(last()).toBe(words.made(check.line!));
    expect(await total([{ id: "cap", quantity: 2 }, { id: "mocha" }])).toBe(2 * 4800 + 8000);
    expect(await total([{ id: "cap", options: ["الحجم: كبير"] }])).toBe(4800 + 1000);
    expect(await total([{ id: "cap" }], new Date(Date.parse(END) - 1))).toBe(4800);
    expect(await total([{ id: "cap" }], new Date(END))).toBe(6000);
    const [stored] = await readTimedOffers(ctx());
    expect(stored).toMatchObject({ itemIds: ["cap"], kind: "percent", value: 20, worth: { beforeMinor: 6000, afterMinor: 4800 }, seen: true });
    expect(timedOfferLine(stored!, CAIRO, new Date())).toBe(check.line);
    vi.setSystemTime(Date.parse(END) + 60_000);
    await cron();
    expect([await total([{ id: "cap" }]), await readTimedOffers(ctx())]).toEqual([6000, []]);
  });

  it("makes a new price and a meal", async () => {
    await make(offer(["mocha"], "price", 6550));
    expect(last()).toContain("موكا بـ 65.50 جنيه بدل 80 لحد");
    // the page lists offers by their start, then by id
    vi.setSystemTime(at(30, 17, 1));
    await make(offer(["cap", "croissant"], "price", 8500));
    expect(last()).toContain("كابتشينو + كرواسون بـ 85 جنيه بدل 100 لحد");
    expect(await total([{ id: "mocha" }, { id: "cap" }, { id: "croissant" }])).toBe(6550 + 6000 + 4000);
    // place 0 is the new price's own card, which opens the item
    expect(await total([{ id: "__bundle_offer_1" }])).toBe(8500);
    expect(await total([{ id: "__bundle_offer_1", options: ["كابتشينو – الحجم: كبير"] }])).toBe(9500);
    expect(await total([{ id: "__bundle_offer_1" }], new Date(END))).toBe("gone");
    expect((await readTimedOffers(ctx())).map((each) => [each.kind, each.worth, each.seen])).toEqual(expect.arrayContaining([
      ["price", { beforeMinor: 8000, afterMinor: 6550 }, true], ["meal", { beforeMinor: 10_000, afterMinor: 8500 }, true]]));
  });

  it("stores what the owner app's own forms would", async () => {
    const products = MENU as unknown as CatalogProduct[], drafted = async (given: NewTimedOffer) => { await make(given); return JSON.parse((await rows()).at(-1)!.draft_json) as unknown; };
    expect(await drafted(offer(["cap"], "percent", 20))).toEqual(draftFromChoice({ ...NO_OFFER, mode: "percent", amount: "20" }, ["cap"], 6000, "ar"));
    expect(await drafted(offer(["mocha"], "price", 6550))).toEqual(draftFromChoice({ ...NO_OFFER, mode: "price", amount: "65.5" }, ["mocha"], 8000, "ar"));
    // a second meal shares no item with the first; its names are too long for a title
    for (const [ids, price] of [[["croissant", "box"], "90"], [["cheese", "tray"], "120.25"]] as const)
      expect(await drafted(offer([...ids], "price", Number(price) * 100))).toEqual(draftFor({ ...withItems(formFor(null, products), [...ids], products), price }, products, "ar", "ar"));
    expect(JSON.parse((await rows()).at(-1)!.draft_json)).toMatchObject({ title: "Combo", titleAr: "كومبو", priceMinorBefore: 16_000 });
    expect((await readTimedOffers(ctx())).find((each) => each.itemIds.includes("tray"))!.title).toBe("كومبو");
  });

  it("refuses before asking, and the write refuses the same and stores nothing", async () => {
    await inApp({ productIds: ["croissant"], discount: { type: "percent", value: 10 }, badge: null }, "taken");
    await saveMenu(repriced("mocha", 9000), false);
    const before = await rows();
    const cases: Array<[NewTimedOffer, string]> = [
      [offer([], "price", 100), "no_items"], [offer(["cap", "cap"], "price", 9000), "same_item_twice"],
      [offer(["hidden"], "percent", 10), "not_shown"], [offer(["loose"], "percent", 10), "not_shown"], [offer(["nothing"], "percent", 10), "not_shown"], [offer(["free"], "price", 100), "no_price"],
      [offer(["cap"], "percent", 95), "bad_percent"], [offer(["cap"], "percent", 12.5), "bad_percent"], [offer(["cap"], "price", 0), "bad_price"], [offer(["cap"], "price", 6000), "not_lower"],
      [offer(["cap", "cheese"], "percent", 10), "meal_needs_price"], [offer(["cap", "cheese"], "price", 15_000), "meal_not_lower"], [offer(["mocha"], "percent", 10), "price_waiting"],
      [offer(["cap"], "percent", 10, { endsAtUtc: new Date(at(30, 16)).toISOString() }), "ended"], [offer(["cap"], "percent", 10, { startsAtUtc: "2027-01-09T00:00:00.000Z" }), "ends_before_start"],
      [offer(["cap"], "percent", 10, { endsAtUtc: "soon" }), "bad_time"], [offer(["croissant"], "percent", 20), "overlap"], [offer(["cap", "croissant"], "price", 5000), "overlap"], [offer(["box", "tray"], "price", 9000), "too_many_choices"],
    ];
    for (const [given, code] of cases) {
      const check = await checkTimedOffer(ctx(), given);
      expect(check.refusals.map((each) => each.code), code).toEqual([code]);
      await makeTimedOffer(ctx(), given, check.print);
      expect(last()).toBe(check.refusals[0]!.line);
    }
    await env.DB.prepare("UPDATE businesses SET plan_tier='T1' WHERE id='nb'").run();
    const unplanned = await checkTimedOffer(ctx(), offer(["cap"], "percent", 10));
    await env.DB.prepare("UPDATE businesses SET plan_tier='T3' WHERE id='nb'").run();
    expect(unplanned.refusals.map((each) => each.code)).toEqual(["not_in_plan"]);
    await env.DB.prepare("UPDATE owner_memberships SET membership_kind='staff' WHERE id='om'").run();
    try { await make(offer(["cap"], "percent", 10)); } finally { await env.DB.prepare("UPDATE owner_memberships SET membership_kind='owner' WHERE id='om'").run(); }
    expect([last(), await rows(), await audits()]).toEqual([botText.notAllowed, before, []]);
  });

  it("refuses when the price changed after the owner was shown the offer", async () => {
    const given = offer(["cap"], "percent", 20), { print } = await checkTimedOffer(ctx(), given);
    await saveMenu(repriced("cap", 7000));
    await makeTimedOffer(ctx(), given, print);
    expect([last(), await rows()]).toEqual([words.changedMeanwhile, []]);
  });

  it("names the checkout offers that come on top", async () => {
    await cafe.setPublished("$.profile.orderDeals", [{ id: "all", kind: "order_off", on: true, pct: 10 }, { id: "off", kind: "order_off", on: false, pct: 15 }, { id: "gift", kind: "buy_get", on: true, buy: 2, get: 1, productIds: ["cap"] },
      { id: "later", kind: "order_off", on: true, pct: 30, from: "2027-02-01" }, { id: "past", kind: "order_off", on: true, pct: 40, to: "2026-12-01" }]);
    const checkout = async (ids: string[]) => (await checkTimedOffer(ctx(), offer(ids, "price", 5000))).warnings.find((each) => each.code === "checkout")?.line;
    expect(await checkout(["cap"])).toBe(words.warned.checkout(["خصم 10% على الطلب", "اشتري 2 كابتشينو وخد 1 كابتشينو ببلاش"]));
    expect(await checkout(["cap", "croissant"])).toBe(words.warned.checkout(["خصم 10% على الطلب"]));
  });

  it("waits for a planned start, and Undo still works after the cron started it", async () => {
    await make(offer(["cap"], "percent", 50, { startsAtUtc: new Date(at(30, 17, 20)).toISOString() }));
    expect(last()).toContain("من الأربعاء 30/12 الساعة 5:20 م لحد الجمعة 8/1 الساعة 11:59 م");
    const [waiting] = await readTimedOffers(ctx());
    expect([await total([{ id: "cap" }]), waiting!.seen]).toEqual([6000, false]);
    vi.setSystemTime(at(30, 17, 21));
    await cron();
    const [running] = await readTimedOffers(ctx());
    expect([await total([{ id: "cap" }]), running!.seen, running!.print]).toEqual([3000, true, waiting!.print]);
    await undoBotChange(ctx(), undoButton());
    expect([last(), await total([{ id: "cap" }]), await readTimedOffers(ctx())]).toEqual([words.undoneMake(timedOfferLine(running!, CAIRO, new Date())), 6000, []]);
  });

  it("ends one, and Undo makes it again with the same content and end", async () => {
    await make(offer(["cap", "croissant"], "price", 8500));
    const [made] = await readTimedOffers(ctx()), [first] = await rows();
    await endTimedOffer(ctx(), made!);
    expect(last()).toBe(words.ended(timedOfferLine(made!, CAIRO, new Date())));
    expect([await total([{ id: "__bundle_offer_0" }]), await readTimedOffers(ctx())]).toEqual(["gone", []]);
    vi.setSystemTime(at(30, 17, 10));
    await undoBotChange(ctx(), undoButton());
    expect([last(), await total([{ id: "__bundle_offer_0" }])]).toEqual([words.undoneEnd(timedOfferLine(made!, CAIRO, new Date())), 8500]);
    expect((await rows()).at(-1)).toMatchObject({ state: "active", draft_json: first!.draft_json, ends_at_utc: first!.ends_at_utc });
    await endTimedOffer(ctx(), made!);
    expect(last()).toBe(words.over);
    expect(await audits()).toEqual(["telegram.timed_offer.make", "telegram.timed_offer.end", "telegram.live_change.undo"]);
  });

  it("never brings one back once its time is over, its price changed, or another offer took the item", async () => {
    const ended = async (until: Partial<NewTimedOffer> = {}) => { await make(offer(["cap"], "percent", 20, until)); await endTimedOffer(ctx(), (await readTimedOffers(ctx()))[0]!); return undoButton(); };
    const over = await ended({ endsAtUtc: new Date(at(30, 17, 5)).toISOString() });
    vi.setSystemTime(at(30, 17, 6));
    await undoBotChange(ctx(), over);
    expect(last()).toBe(words.timeOver);
    const dearer = await ended();
    await saveMenu(repriced("cap", 7000));
    await undoBotChange(ctx(), dearer);
    expect(last()).toBe(words.changedSince);
    await saveMenu(MENU);
    const taken = await ended();
    await inApp({ productIds: ["cap"], discount: { type: "percent", value: 30 }, badge: null }, "theirs");
    await undoBotChange(ctx(), taken);
    expect([last(), await total([{ id: "cap" }])]).toEqual([words.overlaps, 4200]);
    expect((await readTimedOffers(ctx())).map((each) => each.id)).toEqual(["theirs"]);
    expect((await rows()).filter((row) => row.state === "draft")).toEqual([]);
  });

  it("refuses to end or undo over a change made in the app", async () => {
    await make(offer(["cap"], "percent", 20));
    const [shown] = await readTimedOffers(ctx()), [row] = await rows(), undo = undoButton();
    await inApp({ productIds: ["cap"], discount: { type: "percent", value: 25 }, badge: "hot" }, row!.id, row!);
    await endTimedOffer(ctx(), shown!);
    expect(last()).toBe(words.changedMeanwhile);
    await undoBotChange(ctx(), undo);
    expect([last(), await total([{ id: "cap" }])]).toEqual([words.changedSince, 4500]);
  });

  it("ends a day at its last minute on the café's clock, over both clock changes", () => {
    expect([endsAtOf("2027-01-08", null, CAIRO), endsAtOf("2027-01-08", 17 * 60 + 30, CAIRO)]).toEqual([END, "2027-01-08T15:30:00.000Z"]);
    // Cairo's clock goes forward at the midnight that starts Friday 2027-04-30, and back at the one that ends Thursday 2027-10-28
    expect([endsAtOf("2027-04-29", null, CAIRO), endsAtOf("2027-04-30", null, CAIRO), endsAtOf("2027-10-28", null, CAIRO), endsAtOf("2027-10-29", null, CAIRO)])
      .toEqual(["2027-04-29T21:59:00.000Z", "2027-04-30T20:59:00.000Z", "2027-10-28T21:59:00.000Z", "2027-10-29T21:59:00.000Z"]);
  });
});
