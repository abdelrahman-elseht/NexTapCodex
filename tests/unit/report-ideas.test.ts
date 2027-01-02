import { describe, expect, it } from "vitest";
import { ideasRequest } from "../../workers/phase1-foundation/src/bot/openrouter-report-ideas";
import { checkIdeas } from "../../workers/phase1-foundation/src/bot/report-idea-check";
import { factsOf, type Fact, type FactsInput } from "../../workers/phase1-foundation/src/bot/report-idea-facts";
import { lostWords, moneyWords, spanWords } from "../../workers/phase1-foundation/src/bot/report-idea-words";
import type { ReportIdea } from "../../workers/phase1-foundation/src/domain/report-page";
import { reportPageCafe } from "../fixtures/report-page-cafe";
// Covers the report's night ideas without a model: the facts of a day and their "why", and what the check lets through and refuses.

const FRIDAY = "2026-11-13";
function input(state = "", more: Partial<FactsInput> = {}): FactsInput {
  const { sales, times, advice, soldOut } = reportPageCafe(state);
  const at = (day: string, hour: number, minute = 0) => Date.parse(`${day}T00:00:00Z`) + ((hour - 2) * 60 + minute) * 60_000;
  const day = times.days.find((each) => each.day === FRIDAY)!;
  const lostList = state === "fine" ? [] : [{ hour: 20, total: 14_500 }, { hour: 21, total: 19_000 }, { hour: 21, total: 11_500, reason: "unanswered" as const }]
    .map((order) => ({ at: at(FRIDAY, order.hour), reason: "cancelled" as const, currency: "EGP", ...order }));
  return { sales: { ...sales, hours: { openingHours: [] } }, day: FRIDAY, times: { ...day, lostList }, minutes: 5, together: advice.together, soldOut: new Set(soldOut[FRIDAY]), recent: [], ...more };
}
const friday = factsOf(input()), id = (kind: Fact["kind"]) => friday.find((fact) => fact.kind === kind)!.id;
const why = (facts: Fact[], kind: Fact["kind"]) => facts.find((fact) => fact.kind === kind)?.why;
const PHONE = { do_en: "From 8 to 10 PM, receive orders on a second phone too.", do_ar: "من 8 إلى 10 مساءً، استقبل الطلبات على هاتف ثانٍ أيضًا.", action: "add_phone", facts: [id("lost"), id("late")] };
const COMBO = { do_en: "Make an offer on Turkish coffee with Chocolate cookie.", do_ar: "قدّم عرضًا على قهوة تركي مع كوكيز شوكولاتة.", action: "offer", facts: [id("together")] };
const QUIET = { do_en: "Make an offer for 3 to 5 PM only.", do_ar: "جرّب عرضًا من 3 إلى 5 مساءً فقط.", action: "offer", facts: [id("quiet")] };
const STOCK = { do_en: "Prepare a larger quantity of Lemon and mint.", do_ar: "جهّز كمية أكبر من ليمون بالنعناع.", action: "none", facts: [id("sold_out")] };
const check = (ideas: unknown[], facts = friday) => checkIdeas({ ideas }, { facts, menu: input().sales.menu })!;

describe("the facts of a day", () => {
  it("finds what went wrong and what is a chance, with the why in both languages", () => {
    expect(friday.map((fact) => [fact.kind, fact.actions])).toEqual([["lost", ["add_phone", "none"]], ["late", ["add_phone", "none"]], ["together", ["offer"]], ["sold_out", ["none"]], ["quiet", ["offer"]], ["sales", []], ["busy", []]]);
    expect(why(friday, "lost")).toEqual({ en: "3 orders were lost from 8 to 10 PM, worth EGP 450.", ar: "ضاعت 3 طلبات من 8 إلى 10 مساءً، قيمتها 450 ج.م." });
    expect(why(friday, "late")).toEqual({ en: "5 orders waited over 5 minutes for an answer from 8 to 10 PM.", ar: "تأخر الرد على 5 طلبات أكثر من 5 دقائق من 8 إلى 10 مساءً." });
    expect(why(friday, "together")).toEqual({ en: "In the last 30 days, 118 orders had only Turkish coffee. If 1 in 10 adds Chocolate cookie, that is about EGP 531 more a month.",
      ar: "في آخر 30 يومًا، 118 طلبًا فيها قهوة تركي فقط. لو أضاف 1 من كل 10 منها كوكيز شوكولاتة، تزيد مبيعاتك حوالي 531 ج.م في الشهر." });
    expect(why(friday, "quiet")).toEqual({ en: "No order arrived from 3 to 5 PM, and these hours are usually quiet.", ar: "لم يصل أي طلب من 3 إلى 5 مساءً، وهذا الوقت هادئ عادةً." });
  });

  it("keeps the money out of the request", () => {
    const request = ideasRequest(FRIDAY, friday);
    expect(JSON.parse(request)).toMatchObject({ day: "Friday", facts: [{ id: "f1", fact: "3 orders lost from 8 to 10 PM: 2 cancelled, 1 never answered", actions: ["add_phone", "none"] }, {}, { items: [{ en: "Turkish coffee", ar: "قهوة تركي" }, { en: "Chocolate cookie", ar: "كوكيز شوكولاتة" }] }, {}, {}, {}, {}] });
    expect(request).not.toMatch(/EGP|450|531|ج\.م/);
  });

  it("has none on a day when nothing went wrong, and says no money it cannot be sure of", () => {
    expect(factsOf(input("fine", { together: null, soldOut: new Set() })).filter((fact) => fact.kind !== "quiet" && fact.why)).toEqual([]);
    const base = input(), one = { ...base.times!, lost: { 20: 1 }, late: { 20: 1 }, lostList: [base.times!.lostList![0]!] };
    expect(factsOf({ ...base, times: one }).map((fact) => fact.kind)).not.toEqual(expect.arrayContaining(["lost"]));
    const { at, hour, reason } = base.times!.lostList![0]!, unpriced = { at, hour, reason };
    expect(why(factsOf({ ...base, times: { ...base.times!, lostList: [unpriced, ...base.times!.lostList!.slice(1)] } }), "lost")!.en).toBe("3 orders were lost from 8 to 10 PM.");
    expect(factsOf({ ...base, times: undefined }).map((fact) => fact.kind)).toEqual(["together", "sold_out", "quiet", "sales", "busy"]);
  });

  it("does not ask for the same offer again, or for one that is sold already", () => {
    const recent: ReportIdea[] = [{ area: "sales", en: "x", ar: "x", why: { en: "x", ar: "x" }, action: { kind: "offer", items: ["cookie", "turkish"] } }];
    expect(why(factsOf(input("", { recent })), "together")).toBeUndefined();
    const together = { item: { id: "flat-white", name: "Flat white" }, orders: 90, partner: { id: "croissant", name: "Butter croissant", minor: 5_500, currency: "EGP" } };
    expect(why(factsOf(input("", { together })), "together")).toBeUndefined();   // the fixture sells them as one meal
  });

  it("tells an item that fell, in numbers of the last 4 weeks and the 4 before", () => {
    const base = input(), days = base.sales.days.map((day) => day.day < "2026-10-17" ? day : { ...day, items: day.items.filter((item) => item[4]?.id !== "cheesecake") });
    const fell = factsOf({ ...base, sales: { ...base.sales, days } }).find((fact) => fact.kind === "fell")!;
    expect([fell.items[0]!.id, fell.why!.en, fell.why!.ar]).toEqual(["cheesecake", expect.stringMatching(/^Cheesecake sold 0 in the last 4 weeks and \d+ in the 4 before, EGP [\d,]+ less\.$/), expect.stringMatching(/ج\.م\.$/)]);
  });

  it("says hours and counts as Arabic does", () => {
    expect([spanWords({ from: 11, to: 13 }), spanWords({ from: 22, to: 24 })]).toEqual([{ en: "from 11 AM to 1 PM", ar: "من 11 صباحًا إلى 1 ظهرًا" }, { en: "from 10 PM to 12 AM", ar: "من 10 مساءً إلى 12 منتصف الليل" }]);
    const ar = (count: number) => lostWords(count, { from: 20, to: 22 }, moneyWords(123_450, "EGP")).ar.replace(" من 8 إلى 10 مساءً", "");
    expect([1, 2, 11, 103].map(ar)).toEqual(["ضاع طلب واحد، قيمته 1,234.5 ج.م.", "ضاع طلبان، قيمتهما 1,234.5 ج.م.", "ضاع 11 طلبًا، قيمتها 1,234.5 ج.م.", "ضاعت 103 طلبات، قيمتها 1,234.5 ج.م."]);
  });
});

describe("the check of the model's ideas", () => {
  it("shows a good idea with its area, why and action taken from the facts", () => {
    expect(check([PHONE, COMBO, STOCK])).toEqual({ refused: ["twice"], ideas: [
      { area: "lost", en: PHONE.do_en, ar: PHONE.do_ar, action: { kind: "add_phone" }, why: { en: `${why(friday, "lost")!.en} ${why(friday, "late")!.en}`, ar: `${why(friday, "lost")!.ar} ${why(friday, "late")!.ar}` } },
      { area: "sales", en: COMBO.do_en, ar: COMBO.do_ar, action: { kind: "offer", items: ["turkish", "cookie"] }, why: why(friday, "together") }] });
    expect(check([QUIET, STOCK]).ideas.map(({ area, action }) => [area, action])).toEqual([["hours", { kind: "offer", items: [] }], ["sales", { kind: "none" }]]);
    expect(check([QUIET, COMBO]).refused).toEqual(["twice"]);
    expect(check([])).toEqual({ ideas: [], refused: [] });
  });

  it("takes an item whose name has digits and Latin letters", () => {
    const facts: Fact[] = [{ id: "f1", kind: "fell", area: "sales", line: "", actions: ["offer", "item"], items: [{ id: "v60", en: "V60", ar: "V60" }], why: { en: "w", ar: "و" } }];
    const ideas = [{ do_en: "Check the photo of V60 first.", do_ar: "راجع صورة الV60 أولًا.", action: "item", facts: ["f1"] }];
    expect(checkIdeas({ ideas }, { facts, menu: [["v60", "V60", "V60"]] })!.ideas[0]).toMatchObject({ ar: "راجع صورة V60 أولًا.", action: { kind: "item", id: "v60" } });
    for (const [en, ar] of [["Change the photo, description or price of V60.", "غيّر صورة V60 أو وصفه أو سعره."], ["Improve V60.", "حسّن V60."]])
      expect(checkIdeas({ ideas: [{ ...ideas[0], do_en: en, do_ar: ar }] }, { facts, menu: [] })!.refused).toEqual(["vague"]);
    expect(checkIdeas({ ideas: [{ ...ideas[0], do_ar: "راجع سعر V60 أولًا." }] }, { facts, menu: [] })!.refused).toEqual(["not_the_same"]);
  });

  const phone = (en: string, ar: string, more: object = {}) => ({ ...PHONE, do_en: en, do_ar: ar, ...more });
  it.each<[string, object, string]>([
    ["a fact that is not there", { ...PHONE, facts: ["f1", "f99"] }, "facts"],
    ["no fact", { ...PHONE, facts: [] }, "facts"],
    ["a busy hour alone", { ...PHONE, facts: [id("busy"), id("sales")] }, "no_problem"],
    ["an action nobody knows", { ...PHONE, action: "hide" }, "action"],
    ["a second phone with no late or lost order", { ...PHONE, facts: [id("quiet")] }, "action"],
    ["an offer for lost orders", { ...QUIET, facts: [id("lost")] }, "action"],
    ["an hour that is not in its fact", phone("From 7 to 10 PM, receive orders on a second phone.", "من 7 إلى 10 مساءً، استقبل الطلبات على هاتف ثانٍ."), "number"],
    ["the hours of another fact", phone("From 3 to 5 PM, receive orders on a second phone.", "من 3 إلى 5 مساءً، استقبل الطلبات على هاتف ثانٍ."), "number"],
    ["the other half of the day", phone("From 8 to 10 AM, receive orders on a second phone.", "من 8 إلى 10 صباحًا، استقبل الطلبات على هاتف ثانٍ."), "time_of_day"],
    ["a wrong half in Arabic only", phone(PHONE.do_en, "من 8 إلى 10 صباحًا، استقبل الطلبات على هاتف ثانٍ."), "time_of_day"],
    ["hours in one language only", phone(PHONE.do_en, "استقبل الطلبات على هاتف ثانٍ."), "not_the_same"],
    ["today", { ...STOCK, do_en: "Prepare a larger quantity of Lemon and mint today." }, "day"],
    ["today in Arabic", { ...STOCK, do_ar: "جهّز اليوم كمية أكبر من ليمون بالنعناع." }, "day"],
    ["tonight", phone("Tonight from 8 to 10 PM, receive orders on a second phone.", PHONE.do_ar), "day"],
    ["tonight in Arabic", phone(PHONE.do_en, "استقبل طلبات الليلة على هاتف ثانٍ من 8 إلى 10 مساءً."), "day"],
    ["tomorrow", phone(PHONE.do_en, "غدًا من 8 إلى 10 مساءً، استقبل الطلبات على هاتف ثانٍ."), "day"],
    ["the quiet hours with an item that fact does not name", { ...QUIET, do_en: "Make an offer on Turkish coffee from 3 to 5 PM.", do_ar: "قدّم عرضًا على قهوة تركي من 3 إلى 5 مساءً." }, "other_item"],
    ["a number as a word", phone("From eight to ten, receive orders on a second phone.", PHONE.do_ar), "number"],
    ["an Arabic number as a word", phone(PHONE.do_en, "من الثامنة إلى العاشرة، استقبل الطلبات على هاتف ثانٍ."), "number"],
    ["another day", phone("On monday from 8 to 10 PM, receive orders on a second phone.", PHONE.do_ar), "day"],
    ["a length of time", { ...COMBO, do_ar: "اعرض كوكيز شوكولاتة مع القهوة التركي لمدة أسبوع." }, "day"],
    ["money", { ...QUIET, do_en: "Make a 50 EGP offer from 3 to 5 PM." }, "new_name"],
    ["money in small letters", { ...QUIET, do_en: "Make a 50 pounds offer from 3 to 5 PM." }, "money"],
    ["Arabic money", { ...QUIET, do_ar: "جرّب عرضًا بـ 50 جنيهًا من 3 إلى 5 مساءً." }, "arabic"],
    ["Arabic pounds", { ...QUIET, do_ar: "جرّب عرضًا بخمسين جنيهًا من 3 إلى 5 مساءً." }, "money"],
    ["a percent sign", { ...QUIET, do_en: "Make a 10% offer from 3 to 5 PM." }, "characters"],
    ["percent in words", { ...QUIET, do_ar: "جرّب عرضًا 10 بالمئة من 3 إلى 5 مساءً." }, "money"],
    ["a link", { ...QUIET, do_en: "Make an offer on nextap.example from 3 to 5 PM." }, "characters"],
    ["a phone number", phone("Call 01012345678 from 8 to 10 PM on a second phone.", PHONE.do_ar), "number"],
    ["a name of its own", phone("From 8 to 10 PM, have Ahmed answer on a second phone.", PHONE.do_ar), "new_name"],
    ["an item that no fact of it names", { ...QUIET, do_en: "Offer a flat white from 3 to 5 PM." }, "other_item"],
    ["an Arabic item that no fact names", { ...QUIET, do_ar: "اعرض الفلات وايت من 3 إلى 5 مساءً." }, "other_item"],
    ["one item of two, with something else", { ...COMBO, do_en: "Offer Turkish coffee with a second item.", do_ar: "قدّم عرضًا على قهوة تركي مع صنف آخر." }, "no_subject"],
    ["nothing it is about", phone("Receive orders on a second phone.", "استقبل الطلبات على هاتف ثانٍ."), "no_subject"],
    ["dialect", phone(PHONE.do_en, "خلي هاتف تاني يستقبل الطلبات من 8 إلى 10 مساءً."), "dialect"],
    ["a mobile in dialect", phone(PHONE.do_en, "من 8 إلى 10 مساءً، استقبل الأوردرات على هاتف ثانٍ."), "dialect"],
    ["English in the Arabic", phone(PHONE.do_en, "من 8 إلى 10 مساءً، استقبل الطلبات على هاتف second."), "characters"],
    ["Arabic in the English", phone("From 8 to 10 PM, use a second phone هاتف.", PHONE.do_ar), "characters"],
    ["15 words", phone("From 8 to 10 PM, please receive all of the orders on a second phone.", PHONE.do_ar), "length"],
    ["no Arabic", { ...PHONE, do_ar: undefined }, "no_text"],
    ["a sentence that is not about its button", phone("From 8 to 10 PM, have a second person answer.", PHONE.do_ar), "not_the_action"],
  ])("refuses %s", (_what, idea, code) => expect(check([idea])).toEqual({ ideas: [], refused: [code] }));

  it("writes an Arabic item name back as the menu has it, with the small word before it kept", () => {
    const ar = (idea: object) => check([idea]).ideas[0]?.ar;
    expect(ar({ ...COMBO, do_ar: "قدّم عرضًا على القهوة تركي مع الكوكيز شوكولاتة" })).toBe(COMBO.do_ar);
    expect(ar({ ...COMBO, do_ar: "قدّم عرضًا للقهوة التركي والكوكيز الشوكولاتة." })).toBe("قدّم عرضًا لقهوة تركي وكوكيز شوكولاتة.");
    expect(ar({ ...STOCK, do_ar: "اهتم أكثر بالليمون بالنعناع." })).toBe("اهتم أكثر بليمون بالنعناع.");
  });

  it("is null for an answer in another shape, and drops what is not an idea", () => {
    for (const answer of [null, "x", [], { ideas: "x" }]) expect(checkIdeas(answer, { facts: friday, menu: [] })).toBeNull();
    expect(check([null, 5, {}]).refused).toEqual(["shape", "shape", "facts"]);
  });
});
