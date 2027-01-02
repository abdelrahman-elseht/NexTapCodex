import { describe, expect, it } from "vitest";
import type { MenuMap } from "../../workers/phase1-foundation/src/bot/item-search";
import { readTimedOffer, type TimedRead } from "../../workers/phase1-foundation/src/bot/timed-offer-read";
// Covers reading an offer on one item or a meal out of a message: the ways of saying each, what must not be taken for one (a price change, sold
// out, hours, an order discount), and that a word, a count or a condition that is not understood is said and never dropped. Wednesday 30/12/2026.

const item = (id: string, ar: string, en: string, options: unknown[] = []) => ({ id, title: { ar, en }, priceMinor: 6000, options, sectionIds: ["hot"] });
const MENU: MenuMap = { sections: [{ id: "hot", title: { ar: "مشروبات سخنة", en: "Hot drinks" } }], items: [
  item("cap", "كابتشينو", "Cappuccino", [{ title: { ar: "الحجم" }, values: ["صغير", { label: "كبير", priceMinorDelta: 1000 }] }]), item("latte", "لاتيه", "Latte"), item("iced", "لاتيه مثلج", "Iced Latte"),
  item("cro", "كرواسون", "Croissant"), item("burger", "برجر", "Burger"), item("cola", "كولا", "Cola"), item("crispy", "وجبة كريسبي", "Crispy Meal"), item("waffle", "وافل", "Waffle"), item("mac", "مكرونة وجبنة", "Mac and Cheese"),
  item("tea1", "شاي", "Tea"), item("tea2", "شاي", "Mint Tea")] };
const read = (text: string, loose = false) => readTimedOffer(text, "2026-12-30", MENU, loose);
const FRIDAY = { to: "2027-01-01" }, WEEK = { to: "2027-01-05" }, HOURS = { hours: undefined, times: [{ minute: 900 }, { minute: 1020 }] };
const unsaid = { times: [{ minute: 180, unsaid: true }, { minute: 300, unsaid: true }] };
const one = (id: string, more: Partial<TimedRead>) => ({ itemIds: [id], words: [], ...more }), meal = (ids: string[], more: Partial<TimedRead>) => ({ itemIds: ids, words: [], meal: true, ...more });

describe("reading an offer on an item or a meal", () => {
  it.each<[string, TimedRead]>([
    ["خصم 20% على الكابتشينو لحد الجمعة", one("cap", { pct: 20, when: FRIDAY })],
    ["اعمل خصم ٢٠٪ على الكابتشينو", one("cap", { pct: 20 })],
    ["لو سمحت اعملي خصم 20 في المية للكابتشينو لمدة أسبوع", one("cap", { pct: 20, when: WEEK })],
    ["الكابتشينو عليه خصم 15% النهارده بس", one("cap", { pct: 15, when: { from: "2026-12-30", to: "2026-12-30" } })],
    ["عرض على اللاتيه المثلج 10%", one("iced", { pct: 10 })],
    ["كابتشينو بخصم 20% من بكرة لحد 5/1", one("cap", { pct: 20, when: { from: "2026-12-31", to: "2027-01-05" } })],
    ["خصم 20% على الكابتشينو كل جمعة", one("cap", { pct: 20, when: { days: [5] } })],
    ["خصم 20% على اللاتيه كل يوم من 3 لـ 5", one("latte", { pct: 20, when: unsaid })],
    ["خصم 20% على اللاتيه النهارده من 3 لـ 5", one("latte", { pct: 20, when: { from: "2026-12-30", to: "2026-12-30", ...unsaid } })],
    ["خصم 95% على الكابتشينو", one("cap", { pct: 95 })],
    ["الكابتشينو بـ 40 بدل 50 الأسبوع ده", one("cap", { priceMinor: 4000, was: 5000, needsEnd: true })],
    ["الكابتشينو بـ 40 بدل 50 الشهر ده", one("cap", { priceMinor: 4000, was: 5000, when: { to: "2026-12-31" } })],
    ["الكابتشينو ب40جنيه بدل 50 جنيه", one("cap", { priceMinor: 4000, was: 5000 })],
    ["كابتشينو 42.50 بدل 50", one("cap", { priceMinor: 4250, was: 5000 })],
    ["كابتشينو بدل 50 بـ 40 لحد الجمعة", one("cap", { priceMinor: 4000, was: 5000, when: FRIDAY })],
    ["سعر الكابتشينو 40 لحد الجمعة", one("cap", { priceMinor: 4000, when: FRIDAY })],
    ["عرض الكابتشينو بـ 40", one("cap", { priceMinor: 4000 })],
    ["الكابتشينو بـ 40 كل جمعة", one("cap", { priceMinor: 4000, when: { days: [5] } })],
    ["كابتشينو بـ 40 من الجمعة لمدة أسبوع", one("cap", { priceMinor: 4000, when: { from: "2027-01-01", to: "2027-01-07" } })],
    ["كابتشينو وكرواسون بـ 90 لمدة أسبوع", meal(["cap", "cro"], { priceMinor: 9000, when: WEEK })],
    ["وجبة برجر + كولا + كرواسون بـ 200", meal(["burger", "cola", "cro"], { priceMinor: 20_000 })],
    ["اعمل عرض برجر مع الكولا بـ 150 جنيه بدل 170 لحد الجمعة", meal(["burger", "cola"], { priceMinor: 15_000, was: 17_000, when: FRIDAY })],
    ["وجبة كريسبي وكولا بـ 120 لمدة أسبوع", meal(["crispy", "cola"], { priceMinor: 12_000, when: WEEK })],
    ["مكرونة وجبنة ووافل بـ 120 لحد الجمعة", meal(["mac", "waffle"], { priceMinor: 12_000, when: FRIDAY })],
    ["كابتشينو وكابتشينو بـ 90 لحد الجمعة", meal(["cap", "cap"], { priceMinor: 9000, when: FRIDAY })],
    ["كابتشينو وكرواسون بـ 90", { itemIds: ["cap", "cro"], words: [], meal: false, priceMinor: 9000 }],
    ["20% off latte every day from 3pm to 5pm", one("latte", { pct: 20, when: { times: HOURS.times } })],
    ["make a 20% discount on the iced latte until Friday", one("iced", { pct: 20, when: FRIDAY })],
    ["cappuccino 15% off today only", one("cap", { pct: 15, when: { from: "2026-12-30", to: "2026-12-30" } })],
    ["cappuccino for 40 instead of 50 for a week", one("cap", { priceMinor: 4000, was: 5000, when: WEEK })],
    ["cappuccino and croissant for 90 until Friday", meal(["cap", "cro"], { priceMinor: 9000, when: FRIDAY })],
    ["offer: burger + cola for 150 egp", meal(["burger", "cola"], { priceMinor: 15_000 })],
    // names that are not exact, or that two items share, are for the model and the buttons
    ["خصم 20% على الفلات وايت لحد الجمعة", { itemIds: [], words: ["الفلات وايت"], pct: 20, when: FRIDAY }],
    ["خصم 20% على الشاي", { itemIds: [], words: ["شاي"], pct: 20 }],
    ["عرض كابتشينو وكوكيز بـ 90", { itemIds: ["cap"], words: ["كوكيز"], meal: true, priceMinor: 9000 }],
  ])("%s", (text, expected) => { expect(JSON.parse(JSON.stringify(read(text)))).toEqual(JSON.parse(JSON.stringify(expected))); });

  it.each<[string, TimedRead["stop"], string?]>([
    ["2 برجر وكولا بـ 200 لحد الجمعة", "count"], ["برجر واتنين كولا بـ 200 لمدة أسبوع", "count"], ["برجرين وكولا بـ 200 لحد الجمعة", "count"], ["عرض 3 كابتشينو بـ 100", "count"], ["offer 2 burger and cola for 200", "count"], ["1+1 كابتشينو بـ 50 لحد الجمعة", "count"],
    ["خصم 20% على الكابتشينو الكبير", "size"], ["كابتشينو كبير بـ 40 بدل 50", "size"],
    ["خصم 20% على الكابتشينو واللاتيه", "section"], ["خصم 20% على المشروبات السخنة", "section"], ["خصم 20% على كل الأصناف", "section"], ["20% off the whole menu until Friday", "section"],
    ["خصم 20% على الكابتشينو دليفري بس", "conditions"], ["خصم 20% على الكابتشينو لحد الساعة 7", "conditions"], ["خصم 20% على الكابتشينو لو الطلب فوق 200", "conditions"], ["خصم 20% على الكابتشينو بحد أقصى 50 جنيه", "conditions"], ["سعر الكابتشينو 40 لحد الساعة 7", "conditions"], ["خصم 20% على الكابتشينو كل يوم ما عدا الجمعة", "conditions"],
    ["خصم 10 جنيه على الكابتشينو", "amount"], ["خصم 20 على الكابتشينو لحد الجمعة", "amount"], ["10 egp off cappuccino", "amount"],
    ["خصم 20% على الكابتشينو لحد 1/12/2026", "badDates"],
    ["كابتشينو بـ 40 وكرواسون بـ 30 لحد الجمعة", "oneByOne"],
    ["خصم 20% على الكابتشينو للطلبة", "unread", "للطلبه"], ["خصم 20% على الكابتشينو لأول 50 عميل", "count"], ["كابتشينو بالفانيليا بـ 40 بدل 50", "unread", "بالفانيليا"], ["خصم 20% على الكابتشينو بـ 48", "unread", "48"],
  ])("does not make %s, and says why: %s", (text, stop, unread) => { expect(read(text)).toMatchObject({ stop, ...(unread ? { unread } : {}) }); });

  it.each(["الكابتشينو بـ 40", "سعر الكابتشينو 40", "غير سعر الكابتشينو لـ 40", "خلي الكابتشينو بـ 40 جنيه", "cappuccino price 40", "سعر الكابتشينو 40 والكرواسون 30", "الكابتشينو خلص", "الكابتشينو خلص لحد بكرة", "اللاتيه رجع", "اخفي الكابتشينو لحد الجمعة",
    "ضيف كرواسون زعتر بـ 45", "add cookies for 40", "خصم 10% على الأوردر", "خصم 10% على الاوردر لو فوق 250 جنيه", "خصم 20%", "اشتري 2 كابتشينو وخد 1 كرواسون هدية", "قافلين النهارده", "مواعيدنا من 10 الصبح لـ 2 بالليل كل يوم",
    "بكرة هنفتح من 4 العصر", "افتح من 10 لـ 12 كل جمعة", "نزل إعلان: خصم 20% على الكابتشينو", "منيو رمضان من 5/2 لـ 6/3", "منيو خاص بالجمعة", "بعنا 40 كابتشينو النهارده", "هو خصم 20% على الكابتشينو شغال؟", "خصم 20% على الكابتشينو واللاتيه خلص",
    "خصم 20% على الكابتشينو وسعر اللاتيه 70", "خلي الأختام 5 والهدية خصم 20%", "وقف الطلبات نص ساعة", "الكابتشينو زاد 20%"])("is not taken for one: %s", (text) => { expect(read(text)).toBeNull(); });

  it("leaves what is missing open once the model said it is an item offer", () => {
    expect(read("عايز اعمل عرض على الكابتشينو", true)).toEqual({ itemIds: ["cap"], words: [] });
    expect(read("نزل حاجة على الكابتشينو", true)).toMatchObject({ stop: "unread", unread: "حاجه" });
    expect(read("عايز اعمل عرض على صنف", true)).toEqual({ itemIds: [], words: [] });
  });
});
