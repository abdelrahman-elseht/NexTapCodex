import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../../workers/phase1-foundation/src/index";
import { updateSection } from "../../workers/phase1-foundation/src/domain/drafts";
import { orderBook } from "../../workers/phase1-foundation/src/domain/order-book";
import { addOrderDeal, listLiveDeals, switchOrderDeal, type NewDeal } from "../../workers/phase1-foundation/src/domain/order-deal-edit";
import { forgetOrderPages } from "../../workers/phase1-foundation/src/domain/order-page-memory";
import { republishLivePage } from "../../workers/phase1-foundation/src/domain/schedule-republish";
import { at } from "../fixtures/order-sales-cafe";
import { questionsCafe, staff, type QuestionsCafe } from "../fixtures/telegram-questions-cafe";
// Covers adding and ending one checkout offer without the page being sent: priced by the real order route, gone from new
// orders once ended, kept on an order already placed, Undo, the owner's other draft edits left unpublished, and what is
// refused (bad offer, plan, a save made in between) with nothing written.

describe("one checkout offer added or ended", () => {
  let cafe: QuestionsCafe;
  const scope = { businessId: "nb", pageId: "np", actorId: "oi" };
  const bogo: NewDeal = { kind: "buy_get", buy: 2, get: 1, buyItemId: "latte", getItemId: "croissant" };

  beforeEach(async () => {
    forgetOrderPages(); // every test opens a new database with the same slug
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(at(30, 17)); // an hour the café takes orders
    cafe = await questionsCafe();
    // the fixture's items sit in no section, so no order can take them until they do; the last one is hidden
    const catalog = (path: string, method: string, body: unknown) => app.request(`/admin/businesses/nb/pages/np/catalog${path}`, { method, headers: staff, body: JSON.stringify(body) }, cafe.env);
    const item = (id: string, priceMinor: number, visible = true) => ({ id, productCode: id, title: { en: id }, options: [], priceMinor, visible, priceVisible: true, categoryIds: ["menu"] });
    expect((await catalog("", "PUT", { expectedRevision: 2, categories: [{ id: "menu", title: { en: "Menu" } }],
      products: [item("latte", 7_500), item("croissant", 4_000), item("mocha", 8_000, false)] })).status).toBe(200);
    expect((await catalog("/publish", "POST", { expectedRevision: 3 })).status).toBe(200);
    expect((await app.request("/admin/businesses/nb/pages/np/publish", { method: "POST", headers: staff,
      body: JSON.stringify({ expectedDraftRevision: 1, operationId: "menu-publish", idempotencyKey: "menu-publish" }) }, cafe.env)).status).toBeLessThan(300);
  });

  afterEach(async () => { await cafe?.miniflare.dispose(); vi.unstubAllGlobals(); vi.useRealTimers(); });

  const republish = () => republishLivePage(cafe.env, { ...scope, idempotencyKey: crypto.randomUUID() }, "offer");
  const content = () => cafe.env.DB.prepare("SELECT content_json AS draft, published_content_json AS live FROM page_sections WHERE page_id='np' AND section_kind='profile-view'")
    .first<{ draft: string; live: string }>().then((row) => ({ draft: JSON.parse(row!.draft), live: JSON.parse(row!.live) }));

  /** A guest's order of two lattes and a croissant, through the order route, with one staff phone to ring. */
  const ordering = async () => {
    const limiter = { limit: async () => ({ success: true }) };
    Object.assign(cafe.env, { PAGER_PHONE_LIMITER: limiter, PAGER_ORDER_IP_LIMITER: limiter, PAGER_ORDER_PAGE_LIMITER: limiter, PAGER_DEDUPE_LIMITER: limiter,
      VAPID_PUBLIC_KEY: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
      VAPID_PRIVATE_KEY: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", VAPID_SUBJECT: "mailto:pager@example.test" });
    await cafe.env.DB.prepare(`INSERT INTO pager_push_subscriptions(id,page_id,endpoint,p256dh,auth,created_at,updated_at) VALUES ('phone','np','https://push.example.test/phone',
      'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4','BTBZMqHH6r4Tts7J_aSIgg','now','now')`).run();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 201 })));
    let table = 0;
    return async () => {
      const id = crypto.randomUUID();
      const response = await app.request("/api/pager/main", { method: "POST", headers: { "content-type": "application/json", cookie: `nx_pager=${crypto.randomUUID()}` },
        body: JSON.stringify({ idempotencyKey: id, tableNumber: String(table += 1), customerName: "Guest",
          items: [{ id: "latte", name: "Latte", quantity: 2 }, { id: "croissant", name: "Croissant", quantity: 1 }] }) }, cafe.env);
      expect(response.status, await response.clone().text()).toBe(202);
      return { id, totals: (await response.json() as { totals: { totalMinor: number } }).totals };
    };
  };

  it("prices new orders with the offer until it is ended, keeps an older order's price, and Undo puts it back", async () => {
    const place = await ordering();
    const plain = await place();
    // an edit the owner has not published
    await cafe.env.DB.prepare("UPDATE page_sections SET content_json=json_set(content_json,'$.tagline','Not published yet') WHERE page_id='np' AND section_kind='profile-view'").run();

    const deal = await addOrderDeal(cafe.env.DB, { ...scope, offer: bogo });
    await republish();
    const discounted = await place();
    expect(discounted.totals.totalMinor).toBeLessThan(plain.totals.totalMinor);

    const ended = await switchOrderDeal(cafe.env.DB, { ...scope, offerId: deal.id, on: false });
    await republish();
    expect((await place()).totals).toEqual(plain.totals);
    const kept = (await orderBook(cafe.env, "np").history()).find((order) => order.id === discounted.id);
    expect(kept?.sale?.prices?.total).toBe(discounted.totals.totalMinor);
    const { draft, live } = await content();
    expect((await listLiveDeals(cafe.env.DB, scope)).at(-1)).toEqual({ id: deal.id, kind: "buy_get", on: false, buy: 2, get: 1, productIds: ["latte"], freeIds: ["croissant"] });
    expect(draft.orderDeals).toEqual(live.orderDeals);
    expect([draft.tagline, live.tagline === "Not published yet"]).toEqual(["Not published yet", false]);

    await switchOrderDeal(cafe.env.DB, { ...scope, offerId: deal.id, on: true, only: ended });
    await republish();
    expect((await place()).totals).toEqual(discounted.totals);
  });

  it("refuses a bad offer, a plan without offers and an ended or changed one, and never writes over a save made in between", async () => {
    const add = (offer: NewDeal, db = cafe.env.DB) => addOrderDeal(db, { ...scope, offer });
    const start = await content();
    for (const [bad, code] of [[{ ...bogo, get: 0 }, "invalid_order_deals"], [{ ...bogo, buy: 0 }, "invalid_order_deals"], [{ ...bogo, buyItemId: "nothing" }, "invalid_offer_items"],
      [{ ...bogo, getItemId: "mocha" }, "invalid_offer_items"], [{ kind: "order_off", pct: 91 }, "invalid_order_deals"]] as const) {
      await expect(add(bad), JSON.stringify(bad)).rejects.toMatchObject({ code });
    }
    const plan = (tier: string) => cafe.env.DB.prepare("UPDATE businesses SET plan_tier=? WHERE id='nb'").bind(tier).run();
    await plan("T1");
    await expect(add(bogo)).rejects.toMatchObject({ code: "feature_not_entitled" });
    await plan("T3");
    expect(await content()).toEqual(start);

    const same = await add({ ...bogo, getItemId: "latte" });
    expect(same).not.toHaveProperty("freeIds"); // "buy 2 lattes, get a latte" names one item, not a list to give
    const off = { ...scope, offerId: same.id, on: false };
    await expect(switchOrderDeal(cafe.env.DB, { ...off, offerId: "offer-unknown" })).rejects.toMatchObject({ code: "offer_not_found" });
    // an Undo of the add after the owner changed the offer
    await expect(switchOrderDeal(cafe.env.DB, { ...off, only: { draft: { ...same, buy: 3 }, live: { ...same, buy: 3 } } })).rejects.toMatchObject({ code: "offer_unchanged" });
    await switchOrderDeal(cafe.env.DB, off);
    await expect(switchOrderDeal(cafe.env.DB, off)).rejects.toMatchObject({ code: "offer_unchanged" });

    // the owner saves another offer in the app after this change has read the page, just before it writes
    const theirs = { id: "app-made", kind: "order_off", on: true, pct: 5 };
    const ownerSaves = async () => {
      const page = await cafe.env.DB.prepare("SELECT draft_revision AS revision FROM business_pages WHERE id='np'").first<{ revision: number }>();
      const { draft } = await content();
      await updateSection(cafe.env.DB, { ...scope, sectionKind: "profile-view", content: { ...draft, orderDeals: [...draft.orderDeals, theirs] }, expectedRevision: page!.revision });
    };
    let raced = false;
    const racing = { prepare: (sql: string) => cafe.env.DB.prepare(sql), batch: async (statements: Parameters<typeof cafe.env.DB.batch>[0]) => {
      if (!raced) { raced = true; await ownerSaves(); }
      return cafe.env.DB.batch(statements);
    } } as unknown as typeof cafe.env.DB;
    await expect(add({ kind: "order_off", pct: 10 }, racing)).rejects.toMatchObject({ status: 409 });
    expect((await content()).draft.orderDeals.slice(-2).map((deal: { id: string }) => deal.id)).toEqual([same.id, "app-made"]);
  });
});
