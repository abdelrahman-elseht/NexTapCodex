// Loyalty stamps (screens/loyalty.tsx, screens/loyalty-parts/). Every change saves by itself and works at once for stamping
// and cards (the Worker reads the saved program). The guest page carries the stamps line, the number box of table orders and
// the group question from its last publish (domain/publication.ts), so a change to any of those ends with Publish.
import type { Anchor } from "../anchors";
import type { Step, Topic, Words } from "../types";
import { go, goPages, publishPage, saving, step, w, worksNow } from "./steps";

const onScreen = { screen: "loyalty" } as const;
const toLoyalty = go("loyalty", "loyalty.screen", w("Open Loyalty stamps", "افتح «أختام الولاء»"), w("Open Loyalty stamps", "افتح «أختام الولاء»"));
/** From a rule's own page, back to the tabs. */
const back = { via: { anchor: "loyalty.back" as const, say: w("Tap the arrow to go back.", "دوس السهم عشان ترجع.") } };
const tab = (anchor: Anchor, appears: Anchor, name: Words, say: Words) => step("see", anchor, name, say, { ...onScreen, ...back, appears });
const toCard = tab("loyalty.tab-card", "loyalty.program", w("Open Stamp card", "افتح «البطاقة»"), w("Tap Stamp card.", "دوس «البطاقة»."));
const toCustomers = tab("loyalty.tab-customers", "loyalty.fix-phone", w("Open Customers", "افتح «العملاء»"), w("Tap Customers.", "دوس «العملاء»."));
const rule = (anchor: Anchor, appears: Anchor, name: Words, say: Words) => step("see", anchor, name, say, { ...onScreen, appears });
const toFree = (appears: Anchor) => rule("loyalty.change", appears, w("Tap Change", "دوس «تغيير»"), w("Tap Change under the card.", "دوس «تغيير» تحت البطاقة."));
const byItself = w("Each change saves by itself.", "كل تعديل بيتحفظ لوحده.");
/** The two steps that put a saved change on the guest page. */
const publish = (note: Words): Step[] => [
  goPages({ line: w("Your page shows the change only after you publish.", "صفحتك مش بتتغير غير بعد النشر.") }),
  publishPage({ note, careful: w("Publish sends all your saved changes, not only stamps.", "«نشر» بينشر كل تعديلاتك المحفوظة، مش الأختام بس.") }),
];
/** `later`: said after "Not yet", because the saved part already works at the counter. */
const onPage = (title: Words) => ({ ...worksNow(title), later: {
  title: w("Saved. Your page changes when you publish", "اتحفظ. صفحتك هتتغير لما تنشر"),
  plain: w("Saved. Your page changes when you publish", "اتحفظ. صفحتك هتتغير لما تنشر"),
} });
const rewards = [
  step("see", "loyalty.reward", w("Tap the free item", "اضغط على الهدية"), w("Tap the free item.", "اضغط على الهدية."), { ...onScreen, appears: "loyalty.pick" }),
  step("done", "loyalty.pick", w("Pick it", "اخترها"), w("Tap an item on your menu, or Only for stamps to write your own.", "اضغط على صنف من قائمتك، أو «للأختام فقط» لتكتب هديتك."), {
    ...onScreen, ...saving, line: byItself,
  }),
];

export const loyaltySetup: Topic = {
  id: "loyalty-setup",
  title: w("Set up loyalty stamps", "إعداد أختام الولاء"),
  steps: [
    toLoyalty,
    toCard,
    step("see", "loyalty.on", w("Turn stamps on", "شغّل الأختام"), w("Turn on the Stamps switch.", "شغّل مفتاح الأختام."), { ...onScreen, appears: "loyalty.is-on" }),
    toFree("loyalty.stamps"),
    step("tap", "loyalty.stamps", w("Stamps for a free item", "أختام لكل هدية"), w("Set how many stamps give a free item.", "حدد كام ختم يدّي هدية."),
      { ...onScreen, next: w("Use − and +, then tap Next.", "استخدم − و +، وبعدين دوس «التالي»."), fine: w("From 2 to 20.", "من ٢ لـ ٢٠.") }),
    ...rewards,
    ...publish(w("Your page does not show stamps yet", "صفحتك لسه مش بتعرض الأختام")),
  ],
  done: onPage(w("Stamps are on your page now", "الأختام بقت على صفحتك")),
};

export const freeItem: Topic = {
  id: "free-item",
  title: w("Change the free item", "تغيير الهدية المجانية"),
  steps: [
    toLoyalty, toCard, toFree("loyalty.reward"), ...rewards,
    ...publish(w("Your page still shows the old line", "صفحتك لسه بتعرض السطر القديم")),
  ],
  done: onPage(w("Your page shows the new free item now", "صفحتك بتعرض الهدية الجديدة دلوقتي")),
};

export const minimumOrder: Topic = {
  id: "minimum-order",
  title: w("Minimum order for a stamp", "الحد الأدنى للطلب لإعطاء ختم"),
  steps: [
    toLoyalty, toCard,
    rule("loyalty.rule-minimum", "loyalty.minimum", w("Open the smallest order", "افتح أقل طلب"), w("Tap Smallest order for a stamp.", "دوس «أقل طلب يأخذ ختمًا».")),
    step("fill", "loyalty.minimum", w("Type the minimum", "اكتب الحد الأدنى"), w("Type the smallest bill that gets a stamp.", "اكتب أقل فاتورة تاخد ختم."),
      { ...onScreen, shot: { value: "100" }, fine: w("0: every order.", "٠: كل الطلبات."), line: byItself,
        careful: w("An order from your page is checked on its total without delivery.", "طلب صفحتك بيتقارن على إجماليه من غير التوصيل.") }),
  ],
  done: worksNow(w("Saved. It works now", "اتحفظ. شغال دلوقتي")),
};

export const stampLimits: Topic = {
  id: "stamp-limits",
  title: w("Wait and daily limits for stamps", "المدة بين ختمين وأقصى أختام في اليوم"),
  steps: [
    toLoyalty, toCard,
    rule("loyalty.rule-wait", "loyalty.wait", w("Open the wait", "افتح المدة"), w("Tap Time between two stamps.", "دوس «الوقت بين ختمين».")),
    step("fill", "loyalty.wait", w("Wait between stamps", "المدة بين ختمين"), w("Type the wait between stamps on one card.", "اكتب المدة بين ختمين لنفس البطاقة."),
      { ...onScreen, shot: { value: "30" }, fine: w("It stops two stamps in one visit. 0 means no wait.", "بتمنع ختمين في زيارة واحدة. ٠ يعني من غير انتظار.") }),
    rule("loyalty.back", "loyalty.rule-limits", w("Go back", "ارجع"), w("Tap the arrow to go back.", "دوس السهم عشان ترجع.")),
    rule("loyalty.rule-limits", "loyalty.cap", w("Open cashier limits", "افتح حدود الكاشير"), w("Tap Cashier limits.", "دوس «حدود الكاشير».")),
    step("fill", "loyalty.cap", w("Daily limit", "أقصى أختام في اليوم"), w("Type the most stamps a cashier gives a day.", "اكتب أقصى أختام للكاشير في اليوم."),
      { ...onScreen, shot: { value: "50" }, fine: w("It limits mistakes and misuse.", "بيقلل الغلط وسوء الاستخدام."), line: byItself }),
  ],
  done: worksNow(w("Saved. It works now", "اتحفظ. شغال دلوقتي")),
};

export const groupStamps: Topic = {
  id: "group-stamps",
  title: w("Stamps for group orders", "أختام الطلبات الجماعية"),
  steps: [
    toLoyalty, toCard,
    rule("loyalty.rule-group", "loyalty.group", w("Open friends ordering", "افتح طلب الأصحاب"), w("Tap Friends ordering together.", "دوس «طلب الأصحاب معًا».")),
    step("tap", "loyalty.group", w("Choose who gets stamps", "اختار مين ياخد ختم"), w("Tap the choice you want.", "دوس على الاختيار اللي عايزه."),
      { ...onScreen, next: w("One stamp, or one for each friend. Then tap Next.", "ختم واحد، أو ختم لكل صاحب. وبعدين دوس «التالي»."), line: byItself }),
    ...publish(w("Your page still asks the old way", "صفحتك لسه بتسأل بالطريقة القديمة")),
  ],
  done: onPage(w("Your page follows your choice now", "صفحتك ماشية على اختيارك دلوقتي")),
};

export const stampsOff: Topic = {
  id: "stamps-off",
  title: w("Turn loyalty stamps off", "إيقاف أختام الولاء"),
  steps: [
    toLoyalty, toCard,
    step("see", "loyalty.on", w("Turn the switch off", "اقفل المفتاح"), w("Turn off the Stamps switch.", "اقفل مفتاح الأختام."), {
      ...onScreen, appears: "loyalty.is-off", line: w("Stamping stops at once.", "الختم بيقف على طول."),
      risky: {
        title: w("Turn off the Stamps switch.", "اقفل مفتاح الأختام."),
        lose: w("Guests stop getting stamps and free items.", "العملاء مش هياخدوا أختام ولا هدايا."),
        keep: w("Their cards are kept. You can turn it on again.", "كروتهم بتفضل محفوظة. تقدر تشغّلها تاني."),
      },
    }),
    ...publish(w("Your page still shows stamps", "صفحتك لسه بتعرض الأختام")),
  ],
  done: onPage(w("Stamps are off, and gone from your page", "الأختام اتوقفت واتشالت من صفحتك")),
};

const typeNumber = step("fill", "loyalty.fix-phone", w("Type their number", "اكتب رقمه"),
  w("Type the guest's phone number.", "اكتب رقم موبايل العميل."), { ...onScreen, shot: { value: "01001234567" } });
const findCard = (appears: Anchor) => step("see", "loyalty.fix-find", w("Find the card", "هات البطاقة"), w("Tap Find.", "دوس «بحث»."), { ...onScreen, appears });

export const fixStamps: Topic = {
  id: "fix-stamps",
  title: w("Fix a guest's stamps", "تصحيح أختام عميل"),
  steps: [
    toLoyalty, toCustomers, typeNumber, findCard("loyalty.fix-card"),
    step("done", "loyalty.fix-card", w("Add or remove a stamp", "زوّد أو نقّص ختم"), w("Tap + Add a stamp or − Remove one.", "دوس «+ إضافة ختم» أو «− إنقاص ختم»."),
      { ...onScreen, ...saving, note: w("The card changes right away", "البطاقة بتتغير على طول"), line: w("Undo is at the bottom if you pressed by mistake.", "لو دوست بالغلط، «تراجع» تحت.") }),
  ],
  done: worksNow(w("The card is changed", "البطاقة اتغيرت")),
};

export const removeGuest: Topic = {
  id: "remove-guest",
  title: w("Remove a guest", "حذف عميل"),
  steps: [
    toLoyalty, toCustomers, typeNumber, findCard("loyalty.remove"),
    step("see", "loyalty.remove", w("Tap Delete this card", "دوس «حذف هذه البطاقة»"), w("Tap Delete this card.", "دوس «حذف هذه البطاقة»."), { ...onScreen, appears: "loyalty.remove-confirm",
      note: w("Nothing is deleted yet", "لسه مفيش حاجة اتمسحت") }),
    step("done", "loyalty.remove-confirm", w("Delete the card", "امسح البطاقة"), w("Tap Delete the card.", "دوس «احذف البطاقة»."), {
      ...onScreen, ...saving,
      risky: {
        title: w("Tap Delete the card.", "دوس «احذف البطاقة»."),
        lose: w("Their card, stamps and history are deleted for good.", "بطاقته وأختامه وسجله هيتمسحوا على طول."),
        keep: w("Not sure? Close the lesson. Nothing is deleted.", "مش متأكد؟ اقفل الدرس. مفيش حاجة هتتمسح."),
      },
      careful: w("This cannot be undone.", "مينفعش ترجع فيها."),
    }),
  ],
  done: worksNow(w("The guest's card is deleted", "بطاقة العميل اتمسحت")),
};
