import { describe, expect, it } from "vitest";
import { dayQuestion, typedDay } from "../../workers/phase1-foundation/src/bot/offer-day";
import { readOfferTimes } from "../../workers/phase1-foundation/src/bot/offer-times";
import { asksAboutOffers } from "../../workers/phase1-foundation/src/bot/report-ask";
// Covers when an offer runs as messages say it (bot/offer-times.ts): one week day that is a date, every week or asked; hours and ends said in
// full words; an end at an hour; and what is a question about the offers there are. 30 December 2026 is a Wednesday.

const TODAY = "2026-12-30", clean = (value: unknown) => JSON.parse(JSON.stringify(value)) as unknown;
const times = (text: string, today = TODAY) => clean(readOfferTimes(text, today));
const on = (day: string) => ({ from: day, to: day }), hours = (from: number, to: number) => ({ times: [{ minute: from }, { minute: to }] });
const THURSDAY = on("2026-12-31"), ASKED = { weekday: { day: 4 } };

describe("when an offer runs", () => {
  it.each<[string, unknown]>([
    ["يوم الخميس بس", THURSDAY], ["الخميس ده", THURSDAY], ["الخميس الجاي", THURSDAY], ["الخميس اللي جاي", THURSDAY], ["on Thursday only", THURSDAY], ["only on Thursday", THURSDAY], ["next Thursday", THURSDAY], ["this Thursday", THURSDAY],
    ["بكرة الخميس", THURSDAY], ["الخميس 31/12", THURSDAY], ["يوم الخميس", ASKED], ["الخميس", ASKED], ["on Thursday", ASKED],
    ["كل خميس", { days: [4] }], ["كل خميس بس", { days: [4] }], ["every Thursday", { days: [4] }], ["on Thursdays", { days: [4] }], ["يوم الخميس كل اسبوع", { days: [4] }],
    ["يوم الخميس والجمعة", { days: [4, 5] }], ["يوم الخميس ويوم الجمعة بس", { days: [4, 5] }], ["يوم الخميس بس من 4 م لـ 7 م", { ...THURSDAY, ...hours(960, 1140) }],
    ["يوم الخميس لحد 30/1", { ...ASKED, to: "2027-01-30" }], ["من الخميس", { from: "2026-12-31" }],
    // today is that day: which of the two dates is asked too
    ["يوم الأربعاء بس", { weekday: { day: 3, once: true } }],
    ["من ٤ عصراً لـ ٧ مساءً", hours(960, 1140)], ["من 4 عصرا لـ 7 مساء", hours(960, 1140)], ["من 10 صباحاً لـ 2 ظهرا", hours(600, 840)], ["من 4 ونص عصرا لـ 7 مساءا", hours(990, 1140)],
    ["from 3 to 6 pm", hours(900, 1080)], ["from 8 to 10 am", hours(480, 600)], ["from 10 to 2 pm", hours(600, 840)], ["from 10 to 2 am", hours(1320, 120)],
    ["من 4 لـ 7 م", { times: [{ minute: 240, unsaid: true }, { minute: 1140 }] }],
    ["لحد نهاية يناير", { to: "2027-01-31" }], ["لآخر شهر فبراير", { to: "2027-02-28" }], ["until the end of January", { to: "2027-01-31" }], ["لحد نهاية ديسمبر", { to: "2026-12-31" }], ["كل خميس لحد نهاية يناير", { days: [4], to: "2027-01-31" }],
    ["لحد الجمعة من 4 م لـ 7 م", { to: "2027-01-01", ...hours(960, 1140) }], ["لحد الجمعة 4 م لـ 7 م", { to: "2027-01-01", ...hours(960, 1140) }],
  ])("%s", (said, when) => { expect(times(`خصم 20% على اللاتيه ${said}`)).toEqual({ rest: said === "only on Thursday" ? "خصم 20% على اللاتيه only" : "خصم 20% على اللاتيه", when }); });

  it("knows an end at an hour, which no offer keeps, and an end that is over", () => {
    for (const said of ["لحد 30 يناير الساعة 10 الصبح", "لحد الجمعة الساعة 7", "لحد بكرة 10 م", "until Friday at 7 pm"]) expect(times(said), said).toMatchObject({ endHour: true, unclear: true });
    expect(times("لحد نهاية يناير 2026")).toMatchObject({ badDates: true });
    expect(times("لحد الساعة 7")).not.toHaveProperty("endHour");
  });

  it("takes a day with no year that has just passed as over, never as next year's", () => {
    const LAST = "2026-12-31", over = { rest: "خصم 10% على الاوردر", badDates: true };
    for (const said of ["لحد 28/12", "لحد 30/12", "لحد 28 ديسمبر", "من 20/12 لحد 25/12", "من 20 لـ 25 ديسمبر", "من 1/6 لحد 25/12", "من 28/12", "يوم 28/12", "until December 28", "لحد نهاية نوفمبر", "لآخر شهر نوفمبر", "لحد 28/12/2025"]) expect(times(`خصم 10% على الاوردر ${said}`, LAST), said).toMatchObject(over);
    expect(times("لحد 28/12 بس", LAST)).not.toHaveProperty("unclear");
    for (const [said, when] of [["لحد 5/1", { to: "2027-01-05" }], ["لحد 31/12", { to: LAST }], ["لحد 5 يناير", { to: "2027-01-05" }], ["من 31/12 لحد 5/1", { from: LAST, to: "2027-01-05" }], ["لحد 28/12/2027", { to: "2027-12-28" }], ["لحد 28 ديسمبر 2027", { to: "2027-12-28" }],
      ["لحد نهاية يناير", { to: "2027-01-31" }], ["لحد 1/5", { to: "2027-05-01" }], ["until January 5", { to: "2027-01-05" }]] as const) expect(times(said, LAST), said).toEqual({ rest: "", when });
  });

  it("ends hours with no half of the day at the next such hour after the start", () => {
    for (const [said, from, to] of [["من 4 العصر لـ 7", 960, 1140], ["من 2 الضهر لـ 5", 840, 1020], ["من 10 الصبح لـ 2", 600, 840], ["من 10 بالليل لـ 2", 1320, 120], ["من 6 المغرب لـ 12", 1080, 0], ["from 4 pm to 7", 960, 1140]] as const) expect(times(said), said).toEqual({ rest: "", when: hours(from, to) });
    expect(times("من 4 العصر لـ 4")).toEqual({ rest: "", when: { times: [{ minute: 960 }, { minute: 240, unsaid: true }] } });
  });

  it("asks one day with its dates, and takes a typed answer", () => {
    const labels = (when: Parameters<typeof dayQuestion>[0]) => dayQuestion(when, TODAY).choices.map(({ label }) => label);
    expect(labels(ASKED)).toEqual(["الخميس 31/12 بس", "كل خميس"]);
    expect(labels({ weekday: { day: 3 } })).toEqual(["النهارده بس (30/12)", "الأربعاء 6/1 بس", "كل أربعاء"]);
    expect(labels({ weekday: { day: 3, once: true } })).toEqual(["النهارده بس (30/12)", "الأربعاء 6/1 بس"]);
    expect(["كل خميس", "كل أسبوع", "every week", "الخميس ده", "مرة واحدة", "31/12", "كل جمعة", "يوم الخميس", "الجمعة الجاية", "20%"].map((text) => typedDay(text, ASKED, TODAY)))
      .toEqual(["weekly", "weekly", "weekly", "2026-12-31", "2026-12-31", "2026-12-31", null, null, null, null]);
  });
});

describe("a question about the offers there are", () => {
  it.each(["هل فيه عرض على الموكا؟", "ليه الكرواسون مش عليه عرض؟", "فيه خصم على اللاتيه؟", "هل فيه خصم 20% على الموكا", "is there an offer on the mocha?", "امتى العرض بيخلص؟"])("%s", (text) => { expect(asksAboutOffers(text)).toBe(true); });
  it.each(["خصم 20% على الموكا؟", "ممكن تعمل عرض على الموكا؟", "ممكن خصم على الموكا؟", "هل اللاتيه خلص؟", "اقترح عليا عرض؟", "احسن عرض كان ايه؟", "وقف عرض الموكا؟", "can you make an offer on mocha?", "عرض على الموكا", "هل الإعلان فيه عرض؟", "بعنا كام بالعرض؟"])("not %s", (text) => { expect(asksAboutOffers(text)).toBe(false); });
});
