import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ClosedAnswer } from "../../workers/phase1-foundation/src/bot/models";
import { publishPageNow } from "../../workers/phase1-foundation/src/bot/publish-queue";
import { specialText } from "../../workers/phase1-foundation/src/bot/special-menu-texts";
import { botText } from "../../workers/phase1-foundation/src/bot/texts";
import { getCatalog, getPublishedCatalog, saveCatalog, type CatalogInput } from "../../workers/phase1-foundation/src/domain/catalog";
import { servedAt, USUAL, type MenuTime } from "../../workers/phase1-foundation/src/domain/menu-times";
import { CAIRO } from "../fixtures/order-sales-cafe";
import { questionsCafe, type QuestionsCafe } from "../fixtures/telegram-questions-cafe";
// Covers the special menus there are, by message: what runs in the next two weeks, ending one (now, after today, before it starts, one Friday),
// using one again, changing one with the old and the new shown, Undo and its refusal, and nothing written before the yes. Making one is
// phase1-telegram-bot-special-menu.test.ts's; which menu wins on which day is tests/unit/special-menus.test.ts's.

const SCOPE = { businessId: "nb", pageId: "np" };
const { yes, no, undo } = botText.buttons, { buttons } = specialText;
const answer = (questionId: string, optionId: string): ClosedAnswer => ({ questionId, ranked: [{ optionId, confidence: 0.95 }] });
const product = (id: string, ar: string, times?: string[], visible = true) => ({ id, productCode: id, title: { en: id, ar }, options: [], priceMinor: 5_000, visible, priceVisible: true, categoryIds: ["mains"], ...(times ? { times } : {}) });
const special = (id: string, ar: string, when: Partial<MenuTime>): MenuTime => ({ id, name: { ar }, hours: [[600, 600]], only: true, ...when });
const FRIDAY = special("f", "منيو الجمعة", { days: [5] }), RAMADAN = special("r", "منيو رمضان", { from: "2027-02-08", to: "2027-03-08" }), LAST_TEN = special("t", "منيو العشر الأواخر", { from: "2027-02-28", to: "2027-03-08" });
const MENU = { categories: [{ id: "mains", title: { ar: "أطباق" } }], menuTimes: [FRIDAY, RAMADAN, LAST_TEN],
  products: [product("fatta", "فتة", [USUAL, "f", "r"]), product("kebab", "كباب", [USUAL, "f"]), product("kahk", "كحك", ["r"]), product("dates", "بلح", ["t"]), product("tea", "شاي", [])] };

describe("Telegram bot, the special menus there are", () => {
  let cafe: QuestionsCafe, DB: QuestionsCafe["env"]["DB"];
  let say: QuestionsCafe["say"], press: QuestionsCafe["press"], last: QuestionsCafe["last"];
  beforeAll(async () => { vi.useFakeTimers({ toFake: ["Date"] }); clock("2026-12-30T17:00"); cafe = await questionsCafe(); ({ say, press, last } = cafe); DB = cafe.env.DB; });
  beforeEach(async () => {
    clock("2027-02-24T12:00");
    cafe.state.script = () => { throw new Error("the model should not be asked"); };
    cafe.state.catalogPublishes = 0;
    await DB.batch(["audit_events", "telegram_bot_sessions", "bot_publish_queue"].map((table) => DB.prepare(`DELETE FROM ${table}`)));
    await inApp(MENU);
    await publish();
  });
  afterEach(() => expect(cafe.state.textCalls).toBe(0));
  afterAll(async () => { await cafe?.miniflare.dispose(); vi.useRealTimers(); });

  const clock = (wall: string) => vi.setSystemTime(Date.parse(`${wall}:00+02:00`));
  const menu = async () => (await getCatalog(DB, SCOPE))!;
  async function inApp(change: Pick<CatalogInput, "products"> & Partial<CatalogInput>) { await saveCatalog(DB, { ...SCOPE, ...change, expectedRevision: (await menu()).revision, updatedAt: new Date().toISOString() }); }
  const publish = () => publishPageNow(cafe.env, { ...SCOPE, actorId: "oi", now: new Date() });
  const stored = async () => { const { menuTimes, products } = await menu(); return { menuTimes, products: products.map(({ id, times }) => [id, times]) }; };
  const time = async (id: string) => (await menu()).menuTimes!.find((one) => one.id === id)!;
  const audits = async () => await DB.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE operation LIKE 'telegram.special_menu%'").first<number>("n");
  /** What a guest can order at that time in Cairo, from the page as published now. */
  async function served(wall: string) {
    await publish();
    const page = (await getPublishedCatalog(DB, SCOPE))!, off = servedAt({ menuTimes: page.menuTimes ?? [], categories: page.categories }, CAIRO, { at: Date.parse(`${wall}:00+02:00`), late: false });
    return page.products.filter((one) => !off(one)).map((one) => one.id).join(" ");
  }
  const labels = () => cafe.sent.at(-1)!.buttons!.flat().map((button) => button.text);

  it("answers what runs today and in the next two weeks, grouped, and on one day", async () => {
    await say("ايه المنيوهات عندي");
    expect(last()).toBe(["النهارده (الأربعاء، 24 فبراير): \"منيو رمضان\"", "الـ14 يوم الجايين:", "• من 25 فبراير لـ 27 فبراير: \"منيو رمضان\"", "• من 28 فبراير لـ 8 مارس: \"منيو العشر الأواخر\"",
      "• من 9 مارس لـ 10 مارس: المنيو العادي"].join("\n"));
    expect(labels()).toEqual([buttons.end, buttons.change, buttons.make]);
    const whole = last();
    for (const same of ["مين شغال النهارده", "منيو الأسبوع الجاي"]) { await say(same); expect(last(), same).toBe(whole); }
    clock("2027-03-06T12:00");
    await say("وريني المنيوهات الخاصة");
    expect(last()).toBe(["النهارده (السبت، 6 مارس): \"منيو العشر الأواخر\"", "الـ14 يوم الجايين:", "• من 7 مارس لـ 8 مارس: \"منيو العشر الأواخر\"", "• من 9 مارس لـ 11 مارس: المنيو العادي", "• الجمعة، 12 مارس: \"منيو الجمعة\"",
      "• من 13 مارس لـ 18 مارس: المنيو العادي", "• الجمعة، 19 مارس: \"منيو الجمعة\"", "• السبت، 20 مارس: المنيو العادي"].join("\n"));
    await say("what menu runs on Friday");
    expect(last()).toBe("الجمعة، 12 مارس: \"منيو الجمعة\"");
    await say("منيو رمضان امتى؟");
    expect(last()).toBe("• \"منيو رمضان\": من الاثنين، 8 فبراير لـ الاثنين، 8 مارس 2027");
  });

  it("ends one now: nothing before the yes, one publish, the usual menu is back, what is on it alone stays off, and Undo puts it back", async () => {
    const before = await stored(), { revision } = await menu();
    await say("وقف منيو رمضان");
    expect([last(), labels()]).toEqual(["\"منيو رمضان\" (من الاثنين، 8 فبراير لـ الاثنين، 8 مارس 2027). يقف إمتى؟", [buttons.now, buttons.after, no]]);
    await press(buttons.now);
    expect(last()).toBe(["\"منيو رمضان\" هيقف دلوقتي.", "• بداله من دلوقتي: المنيو العادي", "• مش هتتطلب من غيره: كحك", specialText.keeps, specialText.askEnd].join("\n"));
    expect([await stored(), (await menu()).revision, cafe.state.catalogPublishes, await audits()]).toEqual([before, revision, 0, 0]);
    expect(await served("2027-02-24T12:01")).toBe("fatta kahk");
    await press(yes);
    expect([last(), cafe.state.catalogPublishes, await audits(), (await menu()).revision]).toEqual(["تمام، وقفت \"منيو رمضان\"، واتنشر.", 1, 1, revision + 1]);
    expect([await served("2027-02-24T12:01"), await served("2027-02-26T12:00"), await served("2027-03-01T12:00")]).toEqual(["fatta kebab tea", "fatta kebab", "dates"]);
    clock("2027-02-24T12:10");
    await press(undo);
    expect([last(), await stored()]).toEqual(["رجّعت اللي فات: \"منيو رمضان\" زي ما كان، واتنشر.", before]);
  });

  it("ends one after today, cancels one before it starts, and refuses Undo once the app changed a menu time", async () => {
    await say("وقف منيو رمضان");
    await press(buttons.after);
    expect(last()).toContain("• بداله، الخميس، 25 فبراير: المنيو العادي");
    await press(yes);
    expect((await time("r")).to).toBe("2027-02-24");
    await say("الغي منيو العشر الأواخر");
    expect(last()).toContain("هيتلغي قبل ما يبدأ.\n• بداله، الأحد، 28 فبراير: المنيو العادي");
    await press(yes);
    const made = cafe.sent.at(-1)!;
    expect(await served("2027-03-01T12:00")).toBe("fatta kebab tea");
    const { menuTimes, categories, products } = await menu();
    await inApp({ categories, products, menuTimes: menuTimes!.map((one) => one.id === "f" ? { ...one, days: [4, 5] } : one) });
    const after = await stored();
    cafe.sent.push(made);
    await press(undo);
    expect([last(), await stored()]).toEqual([specialText.changedSince, after]);
  });

  it("skips one Friday of a weekly menu, which is back the week after", async () => {
    clock("2027-03-10T12:00");
    const before = await stored();
    await say("وقف منيو الجمعة");
    expect(labels()).toEqual(["المرة دي بس (الجمعة، 12 مارس)", buttons.off, no]);
    await press("المرة دي بس (الجمعة، 12 مارس)");
    expect(last()).toBe(["\"منيو الجمعة\" مش هيشتغل الجمعة، 12 مارس بس.", "• بداله، الجمعة، 12 مارس: المنيو العادي", "• وبيرجع الجمعة، 19 مارس", specialText.askEnd].join("\n"));
    await press(yes);
    expect([await served("2027-03-12T12:00"), await served("2027-03-19T12:00")]).toEqual(["fatta kebab tea", "fatta kebab"]);
    await press(undo);
    expect(await stored()).toEqual(before);
  });

  it("ends a weekly one for good during its night after midnight, and asks how often before it is used again", async () => {
    clock("2027-03-13T01:00");
    await say("ايه المنيوهات عندي");
    expect(last().split("\n")[0]).toBe("النهارده (الجمعة، 12 مارس): \"منيو الجمعة\"");
    await press(buttons.end);
    expect(labels()).toEqual(["المرة دي بس (الجمعة، 12 مارس)", buttons.offNow, buttons.offAfter, no]);
    await press(buttons.offNow);
    await press(yes);
    expect([await served("2027-03-13T01:01"), await served("2027-03-19T12:00")]).toEqual(["fatta kebab tea", "fatta kebab tea"]);
    await say("شغل منيو الجمعة تاني");
    expect(last()).toBe(specialText.repeat([5]));
    for (const label of [specialText.everyWeek, yes]) await press(label);
    expect([await time("f"), await served("2027-03-19T12:00")]).toEqual([FRIDAY, "fatta kebab"]);
  });

  it("uses Ramadan again next year: the calendar's dates, the same items, and those hidden or gone since", async () => {
    await inApp({ ...MENU, products: [...MENU.products, product("konafa", "كنافة", ["r"])] });
    await publish();
    clock("2027-12-01T12:00");
    await inApp({ ...MENU, products: MENU.products.map((one) => one.id === "fatta" ? { ...one, visible: false } : one) });
    await publish();
    const before = await stored();
    await say("شغل منيو رمضان تاني");
    expect(last()).toContain("\"منيو رمضان\": من الجمعة، 28 يناير لـ ");
    await press(buttons.ok);
    expect(last().split("\n").slice(0, 7)).toEqual(["\"منيو رمضان\" من تاني", expect.stringContaining("• الأيام: من الجمعة، 28 يناير لـ ") as string, "• الساعات: اليوم كله لحد ما تقفل", "• الأصناف (1): كحك",
      "• مخفي دلوقتي ومش هيظهر: فتة", "• كان فيه واتمسح من المنيو: كنافة", specialText.onlyThis]);
    expect(await stored()).toEqual(before);
    await press(yes);
    expect([last(), (await menu()).menuTimes!.length, await audits(), await served("2028-02-01T12:00")]).toEqual(["تمام، \"منيو رمضان\" رجع في مواعيده الجديدة، واتنشر.", 3, 1, "kahk"]);
  });

  it("changes the hours, the dates and the items, with the old and the new shown, and Undo puts each back", async () => {
    clock("2027-03-10T12:00");
    const before = await stored();
    await say("خلي منيو الجمعة من ١ الظهر");
    expect(last()).toContain("تعديل \"منيو الجمعة\"\n• الأيام: كل جمعة\n• الساعات: كانت اليوم كله لحد ما تقفل، وهتبقى من 1 م لحد ما تقفل\n");
    expect(await stored()).toEqual(before);
    await press(yes);
    expect([(await time("f")).hours[0]![0], await served("2027-03-12T12:30"), await served("2027-03-12T13:30")]).toEqual([780, "fatta kebab tea", "fatta kebab"]);
    await press(undo);
    expect(await stored()).toEqual(before);

    clock("2027-02-24T12:00");
    await say("زود يومين على رمضان");
    expect(last()).toContain("• الأيام: كانت من الاثنين، 8 فبراير لـ الاثنين، 8 مارس 2027، وهتبقى من الاثنين، 8 فبراير لـ الأربعاء، 10 مارس 2027");
    await press(buttons.items);
    expect(labels().slice(0, 3)).toEqual(["✅ فتة", "▫️ كباب", "✅ كحك"]);
    for (const label of ["✅ فتة", "▫️ كباب", "✅ كحك", buttons.last]) await press(label);
    expect(last()).toContain(`• هيتضاف: كباب\n• هيتشال: فتة\n${specialText.staysOn("كحك")}`);
    await press(yes);
    expect([(await time("r")).to, await served("2027-03-09T12:00")]).toEqual(["2027-03-10", "kebab kahk"]);
    await press(undo);
    expect(await stored()).toEqual(before);
  });

  it("asks which of two with one name, and shows one again when the app changed it before the yes", async () => {
    const twin = special("s", "منيو رمضان", { from: "2027-03-01", to: "2027-03-03" });
    await inApp({ ...MENU, menuTimes: [...MENU.menuTimes, twin], products: MENU.products });
    await publish();
    await say("امسح منيو رمضان");
    expect([cafe.sent.at(-2)!.text, last(), labels().length]).toEqual([specialText.deleteInApp, specialText.which.end, 3]);
    await press(`منيو رمضان (${specialText.when(twin)})`);
    expect(last()).toContain("هيتلغي");
    await inApp({ ...MENU, products: MENU.products, menuTimes: [...MENU.menuTimes, { ...twin, to: "2027-03-02" }, special("x", "يوم خاص", { from: "2027-03-01", to: "2027-03-01" })] });
    await publish();
    const after = await stored();
    await press(yes);
    expect([last().split("\n")[0], await stored()]).toEqual([specialText.changedMeanwhile, after]);
  });

  it("makes one day out of a menu, and takes a wish in other words from the model's closed lists", async () => {
    cafe.state.script = ({ questions }) => questions[0]!.id === "menus" ? [answer("menus", "change"), answer("which_menu", "f")] : [answer("guard", "normal"), answer("intent", "special_menu")];
    await say("محتاج أظبط بتاع الجمعة ده شوية");
    expect([last().endsWith(specialText.whatToChange), labels().includes(yes)]).toEqual([true, false]);
    await press(buttons.oneDay);
    expect(last()).toContain("منيو جديد: \"منيو الجمعة 26 فبراير\"\n• الأيام: الجمعة، 26 فبراير 2027");
    expect(last()).toContain("• بدل \"منيو رمضان\" الجمعة، 26 فبراير، وبيرجع السبت، 27 فبراير");
    await press(yes);
    expect([await served("2027-02-26T12:00"), await served("2027-02-27T12:00")]).toEqual(["fatta kebab", "fatta kahk"]);
  });
});
