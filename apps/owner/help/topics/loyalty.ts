// Loyalty stamps (screens/loyalty.tsx). Saving works at once for stamping and cards (the Worker reads the saved program).
// The guest page carries the stamps line, the number box of table orders and the group question from its last publish
// (domain/publication.ts), so a change to any of those ends with Publish.
import type { Step, Topic, Words } from "../types";
import { go, saving, step, w, worksNow } from "./steps";

const onScreen = { screen: "loyalty" } as const;
const toProgram = go("loyalty", "loyalty.program", w("Open Loyalty stamps", "افتح «أختام الولاء»"), w("Open Loyalty stamps", "افتح «أختام الولاء»"));
const save = (note: Words, more: Partial<Step> = {}) => step("done", "loyalty.save", w("Save it", "احفظ"), w("Tap Save program.", "دوس «حفظ البرنامج»."),
  { ...onScreen, ...saving, note, ...more });
/** The two steps that put a saved change on the guest page. */
const publish = (note: Words): Step[] => [
  go("pages", "pages.publish", w("Go to Pages", "روح للصفحات"), w("Tap Pages.", "دوس «الصفحات»."),
    { line: w("Your page shows the change only after you publish.", "صفحتك مش بتتغير غير بعد النشر.") }),
  step("done", "pages.publish", w("Publish", "انشر"), w("Publish now? Tap Publish.", "تنشر دلوقتي؟ دوس «نشر»."), {
    screen: "pages", note,
    fine: w("This publishes all your saved changes.", "ده بينشر كل تعديلاتك المحفوظة."),
    careful: w("Publish sends all your saved changes, not only stamps.", "«نشر» بينشر كل تعديلاتك المحفوظة، مش الأختام بس."),
    busy: { say: w("Wait a moment.", "استنى لحظة."), note: w("Your page is not changed yet", "صفحتك لسه متغيرتش"), short: w("Publishing…", "بيتنشر…") },
    failed: w("Not published. Read why, then try again.", "متنشرش. اقرا السبب وحاول تاني."),
    later: w("When you’re ready, open Pages and tap Publish.", "لما تخلص، افتح «الصفحات» ودوس «نشر»."),
  }),
];
/** `later`: said after "Not yet", because the saved part already works at the counter. */
const published = (title: Words) => ({ ...worksNow(title), later: {
  title: w("Saved. Your page changes when you publish", "اتحفظ. صفحتك هتتغير لما تنشر"),
  plain: w("Saved. Your page changes when you publish", "اتحفظ. صفحتك هتتغير لما تنشر"),
} });
const rewards = step("tap", "loyalty.reward", w("Write the free item", "اكتب الهدية"), w("Tap the free item boxes.", "دوس على خانات الهدية."), {
  ...onScreen, next: w("Write it in English and Arabic, then tap Next.", "اكتبها بالإنجليزي وبالعربي، وبعدين دوس «التالي»."),
});

export const loyaltySetup: Topic = {
  id: "loyalty-setup",
  title: w("Set up loyalty stamps", "إعداد أختام الولاء"),
  steps: [
    toProgram,
    step("see", "loyalty.on", w("Turn stamps on", "شغّل الأختام"), w("Tick Stamps are on.", "علّم على «الأختام مفعّلة»."), { ...onScreen, appears: "loyalty.is-on" }),
    step("fill", "loyalty.stamps", w("Stamps for a free item", "أختام لكل هدية"), w("Type how many stamps give a free item.", "اكتب كام ختم يدّي هدية."),
      { ...onScreen, shot: { value: "8" }, fine: w("From 2 to 20.", "من ٢ لـ ٢٠.") }),
    rewards,
    save(w("Cashiers can stamp right away", "الكاشير يقدر يختم على طول"), { line: w("Stamps start only after you save.", "الأختام مش بتبدأ غير بعد الحفظ.") }),
    ...publish(w("Your page does not show stamps yet", "صفحتك لسه مش بتعرض الأختام")),
  ],
  done: published(w("Stamps are on your page now", "الأختام بقت على صفحتك")),
};

export const freeItem: Topic = {
  id: "free-item",
  title: w("Change the free item", "تغيير الهدية المجانية"),
  steps: [
    toProgram, rewards,
    save(w("Cashiers see the new free item right away", "الكاشير هيشوف الهدية الجديدة على طول")),
    ...publish(w("Your page still shows the old line", "صفحتك لسه بتعرض السطر القديم")),
  ],
  done: published(w("Your page shows the new free item now", "صفحتك بتعرض الهدية الجديدة دلوقتي")),
};

export const minimumOrder: Topic = {
  id: "minimum-order",
  title: w("Minimum order for a stamp", "الحد الأدنى للطلب لإعطاء ختم"),
  steps: [
    toProgram,
    step("fill", "loyalty.minimum", w("Type the minimum", "اكتب الحد الأدنى"), w("Type the smallest bill that gets a stamp.", "اكتب أقل فاتورة تاخد ختم."),
      { ...onScreen, shot: { value: "100" }, fine: w("Empty or 0: every order.", "فاضي أو ٠: كل الطلبات.") }),
    save(w("It works right away", "بيشتغل على طول"), { careful: w("An order from your page is checked on its total without delivery.", "طلب صفحتك بيتقارن على إجماليه من غير التوصيل.") }),
  ],
  done: worksNow(w("Saved. It works now", "اتحفظ. شغال دلوقتي")),
};

export const stampLimits: Topic = {
  id: "stamp-limits",
  title: w("Wait and daily limits for stamps", "المدة بين ختمين وأقصى أختام في اليوم"),
  steps: [
    toProgram,
    step("fill", "loyalty.wait", w("Wait between stamps", "المدة بين ختمين"), w("Type the wait between stamps on one card.", "اكتب المدة بين ختمين لنفس البطاقة."),
      { ...onScreen, shot: { value: "30" }, fine: w("It stops two stamps in one visit. 0 means no wait.", "بتمنع ختمين في زيارة واحدة. ٠ يعني من غير انتظار.") }),
    step("fill", "loyalty.cap", w("Daily limit", "أقصى أختام في اليوم"), w("Type the most stamps a cashier gives a day.", "اكتب أقصى أختام للكاشير في اليوم."),
      { ...onScreen, shot: { value: "50" }, fine: w("It limits mistakes and misuse.", "بيقلل الغلط وسوء الاستخدام.") }),
    save(w("It works right away", "بيشتغل على طول")),
  ],
  done: worksNow(w("Saved. It works now", "اتحفظ. شغال دلوقتي")),
};

export const groupStamps: Topic = {
  id: "group-stamps",
  title: w("Stamps for group orders", "أختام الطلبات الجماعية"),
  steps: [
    toProgram,
    step("tap", "loyalty.group", w("Choose who gets stamps", "اختار مين ياخد ختم"), w("Tap the choice you want.", "دوس على الاختيار اللي عايزه."),
      { ...onScreen, next: w("One stamp, or one for each guest. Then tap Next.", "ختم واحد، أو ختم لكل عميل. وبعدين دوس «التالي».") }),
    save(w("Staff follow it right away", "الموظفين هيمشوا عليه على طول")),
    ...publish(w("Your page still asks the old way", "صفحتك لسه بتسأل بالطريقة القديمة")),
  ],
  done: published(w("Your page follows your choice now", "صفحتك ماشية على اختيارك دلوقتي")),
};

export const stampsOff: Topic = {
  id: "stamps-off",
  title: w("Turn loyalty stamps off", "إيقاف أختام الولاء"),
  steps: [
    toProgram,
    step("see", "loyalty.on", w("Untick Stamps are on", "شيل علامة «الأختام مفعّلة»"), w("Untick Stamps are on.", "شيل العلامة من «الأختام مفعّلة»."), {
      ...onScreen, appears: "loyalty.is-off",
      risky: {
        title: w("Untick Stamps are on.", "شيل العلامة من «الأختام مفعّلة»."),
        lose: w("Guests stop getting stamps and free items.", "العملاء مش هياخدوا أختام ولا هدايا."),
        keep: w("Their cards are kept. Nothing changes until you save.", "كروتهم بتفضل محفوظة. مفيش حاجة بتتغير غير لما تحفظ."),
      },
    }),
    save(w("Stamping stops as soon as you save", "الختم بيقف أول ما تحفظ")),
    ...publish(w("Your page still shows stamps", "صفحتك لسه بتعرض الأختام")),
  ],
  done: published(w("Stamps are off, and gone from your page", "الأختام اتوقفت واتشالت من صفحتك")),
};

const phoneStep = (anchor: "loyalty.fix-phone" | "loyalty.remove-phone") => step("fill", anchor, w("Type their number", "اكتب رقمه"),
  w("Type the guest's phone number.", "اكتب رقم موبايل العميل."), { ...onScreen, shot: { value: "01001234567" } });

export const fixStamps: Topic = {
  id: "fix-stamps",
  title: w("Fix a guest's stamps", "تصحيح أختام عميل"),
  steps: [
    toProgram,
    phoneStep("loyalty.fix-phone"),
    step("see", "loyalty.fix-find", w("Find the card", "هات البطاقة"), w("Tap Find.", "دوس «بحث»."), { ...onScreen, appears: "loyalty.fix-card" }),
    step("see", "loyalty.fix-card", w("Set the number", "ظبّط العدد"), w("Set it with − and +, then tap Save.", "ظبّطه بـ − و + وبعدين دوس «حفظ»."),
      { ...onScreen, appears: "loyalty.fix-confirm" }),
    step("done", "loyalty.fix-confirm", w("Confirm the change", "أكّد التغيير"), w("Tap Confirm change.", "دوس «تأكيد التغيير»."), { ...onScreen, ...saving,
      note: w("The card changes right away", "البطاقة بتتغير على طول") }),
  ],
  done: worksNow(w("The card is changed", "البطاقة اتغيرت")),
};

export const removeGuest: Topic = {
  id: "remove-guest",
  title: w("Remove a guest", "حذف عميل"),
  steps: [
    toProgram,
    phoneStep("loyalty.remove-phone"),
    step("see", "loyalty.remove", w("Tap Remove", "دوس «حذف»"), w("Tap Remove.", "دوس «حذف»."), { ...onScreen, appears: "loyalty.remove-confirm",
      note: w("Nothing is deleted yet", "لسه مفيش حاجة اتمسحت") }),
    step("done", "loyalty.remove-confirm", w("Delete the card", "امسح البطاقة"), w("Tap Yes, delete the card.", "دوس «نعم، احذف البطاقة»."), {
      ...onScreen, ...saving,
      risky: {
        title: w("Tap Yes, delete the card.", "دوس «نعم، احذف البطاقة»."),
        lose: w("Their card, stamps and history are deleted for good.", "بطاقته وأختامه وسجله هيتمسحوا على طول."),
        keep: w("Not sure? Close the lesson. Nothing is deleted.", "مش متأكد؟ اقفل الدرس. مفيش حاجة هتتمسح."),
      },
      careful: w("This cannot be undone.", "مينفعش ترجع فيها."),
    }),
  ],
  done: worksNow(w("The guest's card is deleted", "بطاقة العميل اتمسحت")),
};
