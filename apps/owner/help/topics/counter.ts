// The lessons of the cashier phone (screens/counter/). They run only there, on the guest the cashier is serving: the
// lesson follows the cashier's own taps and never presses anything. Order jobs are documents (docs-counter.ts): an order
// always wins over a lesson.
import type { Topic } from "../types";
import { busy, step, w, worksNow } from "./steps";
import { blockedOrNoApp } from "./alerts";

/** The stamp controls are on the Stamps page of the bottom bar. */
const onStamps = { via: { anchor: "counter.nav-stamps" as const, say: w("Tap Stamps.", "دوس «الأختام».") } };
const phone = step("fill", "counter.phone", w("Type their number", "اكتب رقمه"),
  w("Type the customer's phone number.", "اكتب رقم هاتف العميل."), { ...onStamps, shot: { value: "01001234567" } });

export const counterStamp: Topic = {
  id: "counter-stamp",
  counter: true,
  title: w("Stamp by the customer's number", "ختم برقم العميل"),
  steps: [
    { ...phone, careful: w("Only for a customer who is here and has paid.", "للعميل اللي موجود ودفع بس.") },
    step("done", "counter.stamp", w("Add the stamp", "ضيف الختم"), w("Tap Add stamp.", "دوس «أضف ختمًا»."), {
      ...onStamps,
      note: w("It counts right away", "بيتحسب على طول"),
      fine: w("A box about the bill? Tick it first.", "لو فيه علامة عن الفاتورة، علّم عليها الأول."),
      busy: busy(w("Adding now", "بيتضاف دلوقتي"), w("Adding…", "بيتضاف…")),
      failed: w("Not added. Read why on the screen.", "الختم متضافش. اقرا السبب على الشاشة."),
    }),
  ],
  done: worksNow(w("The stamp is on the customer's card", "الختم اتضاف على بطاقة العميل")),
};

export const counterName: Topic = {
  id: "counter-name",
  counter: true,
  title: w("Change a customer's name", "تغيير اسم العميل"),
  missing: {
    when: "counter.new-guest",
    title: w("This number has no card yet", "الرقم ده لسه مالوش بطاقة"),
    body: w("A card is made with the first stamp. Nothing was changed.", "البطاقة بتتعمل مع أول ختم. مفيش حاجة اتغيرت."),
  },
  steps: [
    phone,
    step("see", "counter.find", w("Find the card", "هات البطاقة"), w("Tap Find card.", "دوس «ابحث عن البطاقة»."), { ...onStamps, appears: "counter.card" }),
    step("see", "counter.name", w("Tap Change name", "دوس «تغيير الاسم»"), w("Tap Change name, or Add name.", "دوس «تغيير الاسم» أو «إضافة اسم»."),
      { appears: "counter.name-field" }),
    step("fill", "counter.name-field", w("Type the name", "اكتب الاسم"), w("Type their first name.", "اكتب الاسم الأول."), { shot: { value: "Sara" } }),
    step("see", "counter.name-save", w("Save it", "احفظ"), w("Tap Save.", "دوس «حفظ»."), { gone: true, note: w("It changes right away", "بيتغير على طول") }),
  ],
  done: worksNow(w("The name is saved", "الاسم اتحفظ")),
};

/** Sold out today on the cashier phone (screens/counter/sold-out-page.tsx). Any signed-in cashier may do it (CASHIER.md). */
export const counterSoldOut: Topic = {
  id: "counter-sold-out",
  counter: true,
  title: w("Sold out today, on the cashier phone", "«نفد اليوم» من هاتف الكاشير"),
  missing: [
    { when: "counter.sold-out.unpublished", title: w("The customer page is not published", "صفحة العملاء غير منشورة"),
      body: w("Ask the owner to publish it, then start again.", "اطلب من المالك نشرها، ثم ابدأ من جديد.") },
    { when: "counter.sold-out.empty", title: w("The menu has no items", "لا توجد أصناف في القائمة"),
      body: w("Ask the owner to add items and publish them.", "اطلب من المالك إضافة الأصناف ونشرها.") },
  ],
  steps: [
    step("see", "counter.nav-more", w("Tap More", "اضغط «المزيد»"), w("Tap More, at the bottom.", "اضغط «المزيد» بالأسفل."), { appears: "counter.sold-out" }),
    step("see", "counter.sold-out", w("Open Sold out today", "افتح «نفد اليوم»"), w("Tap Sold out today.", "اضغط «نفد اليوم»."), { appears: "counter.sold-out.page" }),
    step("done", "counter.sold-out.toggle", w("Mark the item", "حدد الصنف"), w("Tap Sold out next to the item that ran out.", "اضغط «نفد» بجانب الصنف الذي انتهى."), {
      light: "counter.sold-out.page",
      note: w("Customers see it at once", "يظهر للعملاء فورًا"),
      busy: busy(w("Saving now", "جارٍ الحفظ الآن"), w("Saving…", "جارٍ الحفظ…")),
      failed: w("Not done. Read the line under the item.", "لم يكتمل. اقرأ السطر أسفل الصنف."),
      fine: w("Wrong item? Tap Sell again.", "صنف خطأ؟ اضغط «إعادة البيع»."),
      line: w("It comes back by itself at 4 AM.", "يعود للبيع تلقائيًا الساعة 4 صباحًا."),
    }),
  ],
  done: worksNow(w("Sold out. Customers can’t order it now", "تم. لا يمكن للعملاء طلبه الآن")),
};

export const counterRing: Topic = {
  id: "counter-ring",
  counter: true,
  title: w("Keep the ring on, on the cashier phone", "خلّي الجرس شغال على موبايل الكاشير"),
  missing: blockedOrNoApp("counter", w("On iPhone, open the app from the Home Screen and set up cashier mode there.", "على الآيفون، افتح التطبيق من الشاشة الرئيسية وشغّل وضع الكاشير من هناك.")),
  steps: [
    // Skipped at once on a phone whose alerts are already on: the box is not there.
    step("see", "counter.alerts", w("Turn on order alerts", "شغّل تنبيهات الطلبات"), w("Tap Turn on.", "دوس «تشغيل»."),
      { gone: true, fine: w("If the phone asks about notifications, tap Allow.", "لو الموبايل سأل عن الإشعارات، دوس سماح.") }),
    step("see", "counter.ring", w("Turn on the ring", "شغّل الرنين"), w("Tap Turn on ring.", "دوس «تشغيل الرنين»."), {
      appears: "counter.ring-on", note: w("For this phone only", "للموبايل ده بس"),
      via: { anchor: "counter.nav-orders", say: w("Tap Orders.", "دوس «الطلبات».") },
      careful: w("Keep the app open. If it is closed, you get one normal notification.", "سيب التطبيق مفتوح. لو اتقفل، بيوصلك إشعار عادي مرة واحدة."),
    }),
  ],
  done: worksNow(w("Counter mode is on. Keep this app open", "وضع الكاونتر شغال. سيب التطبيق مفتوح")),
};
