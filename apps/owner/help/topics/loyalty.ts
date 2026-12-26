// Loyalty stamps (screens/loyalty.tsx, screens/loyalty-parts/). Every change saves by itself and works at once for stamping
// and cards (the Worker reads the saved program). The guest page carries the stamps line, the number box of table orders and
// the group question from its last publish (domain/publication.ts), so a change to any of those ends with Publish.
import type { Anchor } from "../anchors";
import type { Step, Topic, Words } from "../types";
import { go, goPages, publishPage, saving, step, w, worksNow } from "./steps";

const onScreen = { screen: "loyalty" } as const;
const toLoyalty = go("loyalty", "loyalty.screen", w("Open Loyalty stamps", "افتح «أختام الولاء»"), w("Open Loyalty stamps", "افتح «أختام الولاء»"));
/** From a rule's own page, back to the tabs. */
const back = { via: { anchor: "loyalty.back" as const, say: w("Tap the arrow to go back.", "اضغط السهم للرجوع.") } };
const tab = (anchor: Anchor, appears: Anchor, name: Words, say: Words) => step("see", anchor, name, say, { ...onScreen, ...back, appears });
const toCard = tab("loyalty.tab-card", "loyalty.program", w("Open Stamp card", "افتح «البطاقة»"), w("Tap Stamp card.", "اضغط «البطاقة»."));
const toCustomers = tab("loyalty.tab-customers", "loyalty.fix-phone", w("Open Customers", "افتح «العملاء»"), w("Tap Customers.", "اضغط «العملاء»."));
const rule = (anchor: Anchor, appears: Anchor, name: Words, say: Words) => step("see", anchor, name, say, { ...onScreen, appears });
const toFree = (appears: Anchor) => rule("loyalty.change", appears, w("Tap Change", "اضغط «تغيير»"), w("Tap Change under the card.", "اضغط «تغيير» تحت البطاقة."));
const byItself = w("Each change saves by itself.", "كل تعديل يُحفظ تلقائيًا.");
/** The two steps that put a saved change on the guest page. */
const publish = (note: Words): Step[] => [
  goPages({ line: w("Your page shows the change only after you publish.", "لا تتغير صفحتك إلا بعد النشر.") }),
  publishPage({ note, careful: w("Publish sends all your saved changes, not only stamps.", "«نشر» ينشر كل تعديلاتك المحفوظة، وليس الأختام فقط."),
    // Held: while Your page loads there is no Publish yet, and no earlier step of Loyalty can bring one.
    // Nothing of this lesson changed the page: nothing to publish, and nothing more to do.
    holds: true,
    via: { anchor: "pages.live", say: w("Your page is already up to date. Close the lesson.", "صفحتك محدّثة بالفعل. أغلق الدرس."), alone: true } }),
];
/** `later`: said after "Not yet", because the saved part already works at the counter. */
const onPage = (title: Words) => ({ ...worksNow(title), later: {
  title: w("Saved. Your page changes when you publish", "تم الحفظ. تتغير صفحتك بعد النشر"),
  plain: w("Saved. Your page changes when you publish", "تم الحفظ. تتغير صفحتك بعد النشر"),
} });
const rewards = [
  step("see", "loyalty.reward", w("Tap the free item", "اضغط على الهدية"), w("Tap the free item.", "اضغط على الهدية."), { ...onScreen, appears: "loyalty.pick" }),
  step("done", "loyalty.pick", w("Pick it", "اخترها"), w("Tap a menu item, or write your own and tap Use this.", "اضغط على صنف، أو اكتب هديتك واضغط «استخدم هذا»."), {
    ...onScreen, ...saving, line: byItself,
  }),
];
/** A card's rules and the free item are changed with stamps on: on the first visit the tab shows no rules. */
const stampsAreOff: NonNullable<Topic["missing"]> = {
  when: "loyalty.is-off", offer: "loyalty-setup",
  title: w("Stamps are off", "الأختام متوقفة"), body: w("Turn them on first.", "شغّلها أولًا."), action: w("Set up stamps", "إعداد الأختام"),
};

export const loyaltySetup: Topic = {
  id: "loyalty-setup",
  title: w("Set up loyalty stamps", "إعداد أختام الولاء"),
  steps: [
    toLoyalty,
    toCard,
    toFree("loyalty.stamps"),
    // Read, not tap: keeping the number as it is must be possible.
    step("read", "loyalty.stamps", w("Stamps for a free item", "عدد الأختام للهدية"), w("Set the stamps with − and +, then tap Next.", "حدد عدد الأختام بـ − و +، ثم اضغط «التالي»."),
      { ...onScreen, fine: w("From 2 to 20.", "من ٢ إلى ٢٠.") }),
    ...rewards,
    step("see", "loyalty.back", w("Go back", "ارجع"), w("Tap the arrow to go back.", "اضغط السهم للرجوع."), { ...onScreen, appears: "loyalty.on" }),
    // Turned on after the pick: "Turn stamps on" with no free item yet opens the picker instead.
    step("see", "loyalty.on", w("Turn stamps on", "شغّل الأختام"), w("Tap Turn stamps on, or the switch.", "اضغط «تشغيل الأختام»، أو المفتاح."), { ...onScreen, appears: "loyalty.is-on" }),
    ...publish(w("Your page does not show stamps yet", "صفحتك لا تعرض الأختام بعد")),
  ],
  done: onPage(w("Stamps are on your page now", "الأختام ظاهرة الآن على صفحتك")),
};

export const freeItem: Topic = {
  id: "free-item",
  title: w("Change the free item", "تغيير الهدية المجانية"),
  missing: stampsAreOff,
  steps: [
    toLoyalty, toCard, toFree("loyalty.reward"), ...rewards,
    ...publish(w("Your page still shows the old line", "صفحتك ما زالت تعرض السطر القديم")),
  ],
  done: onPage(w("Your page shows the new free item now", "صفحتك تعرض الهدية الجديدة الآن")),
};

export const minimumOrder: Topic = {
  id: "minimum-order",
  title: w("Minimum order for a stamp", "الحد الأدنى للطلب لإعطاء ختم"),
  missing: stampsAreOff,
  steps: [
    toLoyalty, toCard,
    rule("loyalty.rule-minimum", "loyalty.minimum", w("Open the smallest order", "افتح أقل طلب"), w("Tap Smallest order for a stamp.", "اضغط «أقل طلب يأخذ ختمًا».")),
    step("fill", "loyalty.minimum", w("Type the minimum", "اكتب الحد الأدنى"), w("Type the smallest bill that gets a stamp.", "اكتب أقل فاتورة تأخذ ختمًا."),
      { ...onScreen, shot: { value: "100" }, fine: w("0: every order.", "٠: كل الطلبات."), line: byItself,
        careful: w("An order from your page is checked on its total without delivery.", "طلب صفحتك يُحسب على إجماليه بدون التوصيل.") }),
  ],
  done: worksNow(w("Saved. It works now", "تم الحفظ. يعمل الآن")),
};

export const stampLimits: Topic = {
  id: "stamp-limits",
  title: w("Wait and daily limits for stamps", "المدة بين ختمين وأقصى أختام في اليوم"),
  missing: stampsAreOff,
  steps: [
    toLoyalty, toCard,
    rule("loyalty.rule-wait", "loyalty.wait", w("Open the wait", "افتح المدة"), w("Tap Time between two stamps.", "اضغط «الوقت بين ختمين».")),
    step("fill", "loyalty.wait", w("Wait between stamps", "المدة بين ختمين"), w("Type the wait, then pick minutes, hours or days.", "اكتب المدة، واختر دقائق أو ساعات أو أيامًا."),
      { ...onScreen, shot: { value: "30" }, fine: w("It stops two stamps in one visit. 0 means no wait.", "تمنع ختمين في زيارة واحدة. ٠ يعني بلا انتظار.") }),
    rule("loyalty.back", "loyalty.rule-limits", w("Go back", "ارجع"), w("Tap the arrow to go back.", "اضغط السهم للرجوع.")),
    rule("loyalty.rule-limits", "loyalty.cap", w("Open cashier limits", "افتح حدود الكاشير"), w("Tap Cashier limits.", "اضغط «حدود الكاشير».")),
    step("fill", "loyalty.cap", w("Daily limit", "أقصى أختام في اليوم"), w("Type the most stamps a cashier gives a day.", "اكتب أقصى أختام للكاشير في اليوم."),
      { ...onScreen, shot: { value: "50" }, fine: w("It limits mistakes and misuse.", "يقلل الأخطاء وسوء الاستخدام."), line: byItself }),
  ],
  done: worksNow(w("Saved. It works now", "تم الحفظ. يعمل الآن")),
};

export const groupStamps: Topic = {
  id: "group-stamps",
  title: w("Stamps for group orders", "أختام الطلبات الجماعية"),
  missing: stampsAreOff,
  steps: [
    toLoyalty, toCard,
    rule("loyalty.rule-group", "loyalty.group", w("Open friends ordering", "افتح طلب الأصحاب"), w("Tap Friends ordering together.", "اضغط «طلب الأصحاب معًا».")),
    step("done", "loyalty.group", w("Choose who gets stamps", "اختر من يأخذ الختم"), w("Tap the other choice to switch.", "اضغط على الاختيار الآخر للتغيير."),
      { ...onScreen, ...saving, line: byItself, fine: w("One stamp, or one for each friend.", "ختم واحد، أو ختم لكل صاحب.") }),
    ...publish(w("Your page still asks the old way", "صفحتك ما زالت تسأل بالطريقة القديمة")),
  ],
  done: onPage(w("Your page follows your choice now", "صفحتك تتبع اختيارك الآن")),
};

export const stampsOff: Topic = {
  id: "stamps-off",
  title: w("Turn loyalty stamps off", "إيقاف أختام الولاء"),
  missing: {
    when: "loyalty.was-off", offer: "",
    title: w("Stamps are already off", "الأختام متوقفة بالفعل"), body: w("There is nothing to turn off.", "لا يوجد ما يمكن إيقافه."), action: w("Done", "تم"),
  },
  steps: [
    toLoyalty, toCard,
    step("see", "loyalty.on", w("Turn the switch off", "أوقف المفتاح"), w("Turn off the Stamps switch.", "أوقف مفتاح الأختام."), {
      ...onScreen, appears: "loyalty.is-off", line: w("Stamping stops at once.", "يتوقف الختم فورًا."),
      risky: {
        title: w("Turn off the Stamps switch.", "أوقف مفتاح الأختام."),
        lose: w("Guests stop getting stamps and free items.", "لن يحصل العملاء على أختام أو هدايا."),
        keep: w("Their cards are kept. You can turn it on again.", "تبقى بطاقاتهم محفوظة. يمكنك تشغيلها مرة أخرى."),
      },
    }),
    ...publish(w("Your page still shows stamps", "صفحتك ما زالت تعرض الأختام")),
  ],
  done: onPage(w("Stamps are off, and gone from your page", "توقفت الأختام وأُزيلت من صفحتك")),
};

const typeNumber = step("fill", "loyalty.fix-phone", w("Type their number", "اكتب رقمه"),
  w("Type the customer's phone number.", "اكتب رقم هاتف العميل."), { ...onScreen, shot: { value: "01001234567" } });
const findCard = (appears: Anchor) => step("see", "loyalty.fix-find", w("Find the card", "ابحث عن البطاقة"), w("Tap Find.", "اضغط «بحث»."), { ...onScreen, appears });
const noCard: NonNullable<Topic["missing"]> = {
  when: "loyalty.no-card", offer: "",
  title: w("No card for this number", "لا توجد بطاقة لهذا الرقم"),
  body: w("Check the number. A card starts with the first stamp.", "راجع الرقم. تبدأ البطاقة مع أول ختم."), action: w("Done", "تم"),
};

export const fixStamps: Topic = {
  id: "fix-stamps",
  title: w("Fix a customer's stamps", "تصحيح أختام عميل"),
  missing: [{ ...stampsAreOff, when: "loyalty.customers-off" }, noCard],
  steps: [
    toLoyalty, toCustomers, typeNumber, findCard("loyalty.fix-card"),
    step("done", "loyalty.fix-card", w("Add or remove a stamp", "أضف أو أنقص ختمًا"), w("Tap + Add a stamp or − Remove one.", "اضغط «+ إضافة ختم» أو «− إنقاص ختم»."),
      { ...onScreen, ...saving, note: w("The card changes right away", "تتغير البطاقة فورًا"), line: w("Undo is at the bottom if you pressed by mistake.", "إذا ضغطت بالخطأ، «تراجع» بالأسفل.") }),
  ],
  done: worksNow(w("The card is changed", "تم تغيير البطاقة")),
};

export const removeGuest: Topic = {
  id: "remove-guest",
  title: w("Remove a customer's card", "حذف بطاقة عميل"),
  // While stamps are off no card shows; the tab has its own line that deletes one by number.
  missing: [{
    when: "loyalty.customers-off", offer: "",
    title: w("Stamps are off", "الأختام متوقفة"),
    body: w("Tap Delete a customer's card, then type the number.", "اضغط «حذف بطاقة عميل»، ثم اكتب الرقم."), action: w("OK", "حسنًا"),
  }, noCard],
  steps: [
    toLoyalty, toCustomers, typeNumber, findCard("loyalty.remove"),
    step("see", "loyalty.remove", w("Tap Delete this card", "اضغط «حذف هذه البطاقة»"), w("Tap Delete this card.", "اضغط «حذف هذه البطاقة»."), { ...onScreen, appears: "loyalty.remove-confirm",
      note: w("Nothing is deleted yet", "لم يُحذف شيء بعد") }),
    step("done", "loyalty.remove-confirm", w("Delete the card", "احذف البطاقة"), w("Tap Delete the card.", "اضغط «احذف البطاقة»."), {
      ...onScreen, ...saving,
      risky: {
        title: w("Tap Delete the card.", "اضغط «احذف البطاقة»."),
        lose: w("Their card, stamps and history are deleted for good.", "تُحذف بطاقته وأختامه وسجله نهائيًا."),
        keep: w("Not sure? Close the lesson. Nothing is deleted.", "لست متأكدًا؟ أغلق الدرس. لن يُحذف شيء."),
      },
      careful: w("This cannot be undone.", "لا يمكن التراجع عن هذا."),
    }),
  ],
  done: worksNow(w("The customer's card is deleted", "تم حذف بطاقة العميل")),
};
