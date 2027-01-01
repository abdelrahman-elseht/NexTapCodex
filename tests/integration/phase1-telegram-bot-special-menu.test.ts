import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ClosedAnswer } from "../../workers/phase1-foundation/src/bot/models";
import { publishPageNow } from "../../workers/phase1-foundation/src/bot/publish-queue";
import { specialText } from "../../workers/phase1-foundation/src/bot/special-menu-texts";
import { botText } from "../../workers/phase1-foundation/src/bot/texts";
import { getCatalog, getPublishedCatalog, saveCatalog, type CatalogInput } from "../../workers/phase1-foundation/src/domain/catalog";
import { servedAt, USUAL, type MenuTime } from "../../workers/phase1-foundation/src/domain/menu-times";
import { at, CAIRO } from "../fixtures/order-sales-cafe";
import { questionsCafe, type QuestionsCafe } from "../fixtures/telegram-questions-cafe";
// Covers making a special menu by message: what starts one, Ramadan and a weekly one from the first word to the published page, the ticks
// (pressed, typed, 300 items), nothing written before the yes, a menu of the same rank, a menu added to the usual one, edits in the app
// meanwhile, the plan, and Undo. Which menu wins on which day is tests/unit/special-menus.test.ts's.

const SCOPE = { businessId: "nb", pageId: "np" };
const { yes, no, undo, publishAll, draftOnly } = botText.buttons, { buttons } = specialText;
const answer = (questionId: string, optionId: string, confidence = 0.95): ClosedAnswer => ({ questionId, ranked: [{ optionId, confidence }] });
const product = (id: string, ar: string, categoryIds: string[], times?: string[]) => ({ id, productCode: id, title: { en: id, ar }, options: [], priceMinor: 5_000, visible: id !== "secret", priceVisible: true, categoryIds, ...(times ? { times } : {}) });
const BREAKFAST: MenuTime = { id: "b", name: { ar: "الفطار", en: "Breakfast" }, hours: [[480, 720]] };
const WEEKEND: MenuTime = { id: "w", name: { ar: "منيو الويكند", en: "Weekend" }, days: [5, 6], hours: [[0, 0]], only: true };
const MENU = {
  categories: [{ id: "mains", title: { ar: "أطباق" } }, { id: "morning", title: { ar: "فطار" }, times: ["b"] }, { id: "drinks", title: { ar: "مشروبات" } }],
  products: [product("fatta", "فتة", ["mains"]), product("kebab", "كباب", ["mains"], [USUAL, "w"]), product("secret", "سر", ["mains"]), product("eggs", "بيض", ["morning"]),
    product("omelette", "أومليت", ["morning"], []), product("tea", "شاي", ["drinks"], []), product("juice", "عصير", ["drinks"])],
  menuTimes: [BREAKFAST, WEEKEND],
};

describe("Telegram bot special menus", () => {
  let cafe: QuestionsCafe, DB: QuestionsCafe["env"]["DB"];
  let say: QuestionsCafe["say"], press: QuestionsCafe["press"], last: QuestionsCafe["last"];
  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(at(30, 17));
    cafe = await questionsCafe();
    ({ say, press, last } = cafe);
    DB = cafe.env.DB;
  });
  beforeEach(async () => {
    vi.setSystemTime(at(30, 17));
    cafe.state.script = () => { throw new Error("the model should not be asked"); };
    Object.assign(cafe.state, { catalogPublishes: 0, edits: 0 });
    await DB.batch(["audit_events", "telegram_bot_sessions", "bot_publish_queue"].map((table) => DB.prepare(`DELETE FROM ${table}`)));
    await inApp(MENU);
    await publish();
  });
  afterEach(() => expect(cafe.state.textCalls).toBe(0));
  afterAll(async () => { await cafe?.miniflare.dispose(); vi.useRealTimers(); });

  const menu = async () => (await getCatalog(DB, SCOPE))!;
  /** A save in the owner app. */
  async function inApp(change: Pick<CatalogInput, "products"> & Partial<CatalogInput>) {
    await saveCatalog(DB, { ...SCOPE, ...change, expectedRevision: (await menu()).revision, updatedAt: new Date().toISOString() });
  }
  const publish = () => publishPageNow(cafe.env, { ...SCOPE, actorId: "oi", now: new Date() });
  const follows = async () => { const { menuTimes, categories, products } = await menu(); return { menuTimes, categories: categories.map(({ id, times }) => [id, times]), products: products.map(({ id, times }) => [id, times]) }; };
  /** What a guest can order at that time in Cairo, from the published page. */
  async function served(wall: string) {
    const page = (await getPublishedCatalog(DB, SCOPE))!, off = servedAt({ menuTimes: page.menuTimes ?? [], categories: page.categories }, CAIRO, { at: Date.parse(`${wall}:00+02:00`), late: false });
    return page.products.filter((one) => !off(one)).map((one) => one.id).join(" ");
  }
  const labels = () => cafe.sent.at(-1)!.buttons!.flat().map((button) => button.text);
  const tap = async (...names: string[]) => { for (const name of names) await press(labels().find((label) => label.replace(/^(?:✅|▫️) /, "") === name) ?? name); };
  const session = async () => await DB.prepare("SELECT state_json FROM telegram_bot_sessions").first<string>("state_json");

  it("makes a Ramadan menu with buttons, shows it all before the yes, and the published page serves it on its days only", async () => {
    const before = await follows(), { revision } = await menu();
    await say("عايز منيو رمضان");
    expect(last()).toBe("\"منيو رمضان\": من الاثنين، 8 فبراير لـ الاثنين، 8 مارس 2027.\nده حسب التقويم، والهلال ممكن يفرّق يوم. قدّمه أو أخّره، أو اكتب تاريخ تاني.");
    await tap(buttons.later);
    expect([last().split("\n")[0], cafe.state.edits]).toEqual(["\"منيو رمضان\": من الثلاثاء، 9 فبراير لـ الثلاثاء، 9 مارس 2027.", 1]);
    await tap(buttons.earlier, buttons.ok, specialText.only);
    expect(last()).toBe("\"منيو رمضان\" - قسم 1 من 3: أطباق\nدوس على الصنف تختاره أو تشيله، أو اكتب أسماء الأصناف.\nاخترت لحد دلوقتي: 0");
    expect(labels()).toEqual(["▫️ فتة", "▫️ كباب", buttons.all, buttons.none, buttons.next, buttons.finish, buttons.back, no]);
    const messages = cafe.sent.length;
    await tap(buttons.all, "كباب", "كباب", buttons.next, "بيض", buttons.next, "شاي");
    expect([cafe.sent.length, labels().slice(0, 2)]).toEqual([messages, ["✅ شاي", "▫️ عصير"]]);
    await tap(buttons.last);
    expect(last()).toBe(["منيو جديد: \"منيو رمضان\"", "• الأيام: من الاثنين، 8 فبراير لـ الاثنين، 8 مارس 2027", "• الساعات: اليوم كله لحد ما تقفل", "• الأصناف (4): فتة، كباب، بيض، شاي",
      "• وقتها مفيش غير الأصناف دي تتطلب، وباقي المنيو بيقف.", "• بدل \"منيو الويكند\" 8 أيام من 12 فبراير لـ 6 مارس، وبيرجع الجمعة، 12 مارس",
      "• بعده، من الثلاثاء، 9 مارس: المنيو العادي", "أعمله؟"].join("\n"));
    expect([(await menu()).revision, await follows(), cafe.state.catalogPublishes]).toEqual([revision, before, 0]);

    await press(yes);
    expect([last(), labels()]).toEqual(["تمام، عملت \"منيو رمضان\"، واتنشر.", [undo]]);
    expect([(await menu()).revision, cafe.state.catalogPublishes, cafe.state.liveRepublishes, cafe.decisionCalls.length]).toEqual([revision + 1, 1, 0, 0]);
    await publish();
    expect(await Promise.all(["2027-02-07T12:30", "2027-02-10T15:00", "2027-02-12T15:00", "2027-03-10T15:00", "2027-03-12T15:00"].map(served)))
      .toEqual(["fatta kebab omelette tea juice", "fatta kebab eggs tea", "fatta kebab eggs tea", "fatta kebab omelette tea juice", "kebab"]);

    await press(undo);
    expect(last()).toBe(`${specialText.undone("منيو رمضان")}، واتنشر.`);
    expect([await follows(), cafe.state.catalogPublishes]).toEqual([before, 2]);
  });

  it("asks every week or the next time only, and changes the items, hours and name from the confirmation", async () => {
    await say("عايز منيو خاص بالجمعة");
    expect([last(), labels()]).toEqual([specialText.repeat([5]), [specialText.everyWeek, "الجاي بس (الجمعة، 1 يناير)", buttons.otherDays, buttons.back, no]]);
    await tap("الجاي بس (الجمعة، 1 يناير)", specialText.only);
    await say("فتة والعصير");
    expect(last()).toContain("ضفت: فتة، عصير\n\n");
    await say("كفته");
    expect(last()).toContain(specialText.noSuchItem);
    await tap(buttons.finish);
    expect(last()).toContain("• الأيام: الجمعة، 1 يناير 2027\n");
    expect(last()).toContain("• بدل \"منيو الويكند\" الجمعة، 1 يناير، وبيرجع السبت، 2 يناير\n• بعده، من السبت، 2 يناير: \"منيو الويكند\"");
    await tap(buttons.when, buttons.ok, specialText.everyWeek, "الجديد: منيو الجمعة", buttons.hours);
    await say("من 6 لـ 11");
    expect(last()).toContain(specialText.badHours);
    await say("من 6 المغرب لـ 2 بالليل");
    await tap("الجديد: منيو الجمعة", buttons.name);
    cafe.state.script = () => [answer("guard", "normal")];
    await say("ليلة الجمعة");
    expect(last()).toBe(["منيو جديد: \"ليلة الجمعة\"", "• الأيام: كل جمعة", "• الساعات: من 6 م لـ 2 ص", "• الأصناف (2): فتة، عصير", specialText.onlyThis, "• بدل \"منيو الويكند\" أيام الجمعة", specialText.otherDays, specialText.ask].join("\n"));
    await say("تمام");
    await publish();
    expect(await Promise.all(["2027-01-08T15:00", "2027-01-08T19:00", "2027-01-09T01:00", "2027-01-09T15:00"].map(served))).toEqual(["kebab", "fatta juice", "fatta juice", "kebab"]);
  });

  it("lets the owner settle a menu of the same rank for the one there was", async () => {
    await say("منيو للويكند");
    await tap(specialText.everyWeek, specialText.only, "فتة", buttons.finish);
    expect([last(), labels()]).toEqual([specialText.clash("منيو الويكند", "منيو الويكند", "أيام الجمعة والسبت"), ["الجديد: منيو الويكند", "منيو الويكند", buttons.when, buttons.back, no]]);
    await press("منيو الويكند");
    expect(last()).toContain("• \"منيو الويكند\" هو اللي هيشتغل أيام الجمعة والسبت");
    await press(yes);
    await publish();
    expect([(await menu()).menuTimes!.map((time) => time.id === "w" || time.id === "b" ? time.id : "new"), await served("2027-01-08T15:00")]).toEqual([["b", "new", "w"], "kebab"]);
  });

  it("starts from each wish with the patterns, and from the model's closed list when the words do not say what for", async () => {
    for (const [message, reply] of [["منيو للعشر الأواخر", "28 فبراير"], ["منيو العيد", specialText.whichEid], ["منيو عيد الأضحى", "16 مايو"], ["Christmas menu", specialText.whichChristmas], ["a menu from Sunday to Wednesday", specialText.repeat([0, 1, 2, 3])],
      ["منيو من 5/3 لـ 10/3", specialText.whichMode("منيو خاص")], ["منيو يوم 30/2", specialText.badDates], ["عايز منيو خاص", specialText.whichOccasion]] as const) {
      await say(message);
      expect(cafe.sent.slice(-2).map((sent) => sent.text).join("\n"), message).toContain(reply);
    }
    await tap("الكريسماس");
    expect(labels().slice(0, 2)).toEqual(["السبت، 25 ديسمبر", "الخميس، 7 يناير"]);
    cafe.state.script = ({ questions }) => questions[0]!.id === "occasion" ? [answer("occasion", "ramadan")] : [answer("guard", "normal"), answer("intent", "special_menu")];
    await say("الشهر الكريم داخل وعايزين أكل مختلف للصايمين");
    expect(last()).toContain("منيو رمضان");
    await say("وقف منيو رمضان");
    expect(last()).toBe(botText.notInBotYet);
  });

  it("ends with no or another request, and writes nothing", async () => {
    const { revision } = await menu();
    await say("منيو رمضان");
    const old = cafe.sent.at(-1)!;
    await press(no);
    expect(last()).toBe(botText.cancelled);
    await say("منيو رمضان");
    await tap(buttons.ok, specialText.only, buttons.all);
    await say("سعر الفتة 90");
    expect(last()).toContain("فتة من 50 جنيه لـ 90 جنيه");
    cafe.sent.push(old);
    await press(buttons.ok);
    expect([cafe.sent.at(-1), (await menu()).revision]).toEqual([old, revision]);
  });

  it("adds items to the usual menu: offers only those it leaves out at times", async () => {
    await say("منيو رمضان");
    await tap(buttons.ok, specialText.added);
    expect(labels().slice(0, 1)).toEqual(["▫️ بيض"]);
    await tap("بيض", buttons.last);
    expect(last()).toContain("• \"منيو الويكند\" هو اللي هيشتغل 8 أيام من 12 فبراير لـ 6 مارس");
    await press(yes);
    await publish();
    expect(await Promise.all(["2027-02-07T15:00", "2027-02-10T15:00"].map(served))).toEqual(["fatta kebab omelette tea juice", "fatta kebab eggs omelette tea juice"]);
  });

  it("keeps edits made in the app: shows the menu again when it changed, asks about unpublished ones, and Undo refuses", async () => {
    await say("منيو رمضان");
    await tap(buttons.ok, specialText.only, buttons.all, buttons.next, buttons.next, "شاي", buttons.last);
    await inApp({ ...MENU, products: MENU.products.filter((one) => one.id !== "tea").map((one) => one.id === "fatta" ? { ...one, priceMinor: 9_900 } : one) });
    await press(yes);
    expect(last()).toContain(`${specialText.changedMeanwhile}\nمنيو جديد`);
    expect([last().includes("• الأصناف (2): فتة، كباب"), last().includes(botText.otherEdits), labels().slice(0, 2)]).toEqual([true, true, [publishAll, draftOnly]]);
    await press(draftOnly);
    expect([last(), cafe.state.catalogPublishes]).toEqual(["تمام، عملت \"منيو رمضان\". اتحفظ في المسودة، وتقدر تنشره من التطبيق.", 0]);
    expect((await menu()).products.map(({ id, priceMinor }) => [id, priceMinor])[0]).toEqual(["fatta", 9_900]);

    const made = cafe.sent.at(-1)!, { menuTimes, categories, products } = await menu();
    await inApp({ categories, products, menuTimes: menuTimes!.map((time) => time.id === "b" ? { ...time, hours: [[420, 720]] } : time) });
    const after = await follows();
    cafe.sent.push(made);
    await press(undo);
    expect([last(), await follows()]).toEqual([specialText.changedSince, after]);
  });

  it("refuses without the plan, also in the middle, and with no permission", async () => {
    await say("منيو رمضان");
    const { revision } = await menu();
    await DB.prepare("UPDATE businesses SET plan_pro=0 WHERE id='nb'").run();
    await press(buttons.ok);
    expect(last()).toBe(botText.botNotInPlan);
    await DB.prepare("UPDATE businesses SET plan_pro=1 WHERE id='nb'").run();
    await say("منيو رمضان");
    await tap(buttons.ok, specialText.only, "فتة", buttons.finish);
    await DB.batch([DB.prepare("UPDATE owner_memberships SET membership_kind='staff' WHERE id='om'"), DB.prepare("DELETE FROM owner_page_grants WHERE membership_id='om'"),
      DB.prepare("INSERT INTO owner_page_grants(membership_id,business_id,page_id,capability,active,revision,updated_at) VALUES ('om','nb','np','page:read',1,1,'now')")]);
    await press(yes);
    await DB.batch([DB.prepare("UPDATE owner_memberships SET membership_kind='owner' WHERE id='om'"), DB.prepare("DELETE FROM owner_page_grants WHERE membership_id='om'")]);
    expect([last(), (await menu()).revision]).toEqual([botText.notAllowed, revision]);
  });

  it("holds every tick of a menu of 300 items in the saved chat, a page at a time", async () => {
    await inApp({ categories: [{ id: "mains", title: { ar: "أطباق" } }], menuTimes: [], products: Array.from({ length: 300 }, (_, index) => product(`${crypto.randomUUID()}`, `صنف ${index}`, ["mains"])) });
    await say("منيو رمضان");
    await tap(buttons.ok, specialText.only, buttons.all, buttons.more(1, 30));
    expect([labels()[0], last().includes("اخترت لحد دلوقتي: 300")]).toEqual(["✅ صنف 10", true]);
    expect((await session())!.length).toBeLessThan(4_096);
    expect(Math.max(...cafe.sent.at(-1)!.buttons!.flat().map((button) => button.callbackData.length))).toBeLessThan(64);
    await tap(buttons.last);
    expect(last()).toContain("صنف 9 وكمان 290");
    await press(publishAll);
    const id = (await menu()).menuTimes![0]!.id;
    expect((await menu()).products.every((one) => one.times?.join() === `${USUAL},${id}`)).toBe(true);
  });
});
