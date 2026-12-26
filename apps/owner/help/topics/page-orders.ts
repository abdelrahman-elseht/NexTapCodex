// Order types and charges: both on the Ordering screen under Everything else on Your page, saved to the draft and
// published with it. Changing the currency converts nothing, which is said before the change.
import type { Topic } from "../types";
import { fillAndSave, goPages, openPart, publishPage, published, step, w } from "./steps";

const ordering = openPart("order-modes", "order.types", w("Open Ordering", "افتح «الطلب»"), w("Tap Ordering.", "اضغط «الطلب»."));

export const orderTypes: Topic = {
  id: "order-types",
  title: w("Choose how guests get their order", "اختيار طريقة استلام الطلب"),
  steps: [
    goPages(),
    { ...ordering, line: w("It is under Everything else.", "تجده في «كل الباقي».") },
    fillAndSave("question.screen", w("Turn types on or off", "شغّل الأنواع أو أوقفها"),
      w("Tap a card to turn it on or off, then Done.", "اضغط على البطاقة لتشغيلها أو إيقافها، ثم «تم»."), {
        line: w("When each type takes orders is under Order times.", "مواعيد كل نوع في «مواعيد الطلب»."),
        careful: w("Keep at least one on. Some business types offer only some of them.", "أبقِ نوعًا واحدًا على الأقل. بعض الأنشطة لا تتوفر لها كل الأنواع."),
      }),
    publishPage(),
  ],
  done: published,
};

export const orderCharges: Topic = {
  id: "order-charges",
  title: w("Delivery price, tax, table service and currency", "سعر التوصيل والضريبة والخدمة والعملة"),
  steps: [
    goPages(),
    ordering,
    step("see", "ordering.tax", w("Open Tax", "افتح «الضريبة»"), w("Tap Tax.", "اضغط «الضريبة»."), {
      appears: "order.charges", light: "question.screen", room: true, screen: "pages",
      line: w("Delivery price and Table service open the same way.", "تفتح «سعر التوصيل» و«خدمة الطاولة» بالطريقة نفسها."),
    }),
    fillAndSave("question.screen", w("Answer and save", "أجب واحفظ"), w("Choose your answer, then tap Done.", "اختر إجابتك، ثم اضغط «تم»."), {
      line: w("The bill on top shows what a guest pays.", "الفاتورة في الأعلى توضح ما سيدفعه العميل."),
      fine: w("Wrong currency? Tap Currency at the bottom.", "العملة خاطئة؟ اضغط «العملة» في الأسفل."),
      careful: w("A new currency changes every price's currency, not its number. Check your prices and offer names.", "العملة الجديدة تغيّر عملة كل الأسعار دون تغيير الأرقام. راجع أسعارك وأسماء العروض."),
    }),
    // The answer goes back to Ordering, which has no Publish: its own Done leads out.
    step("see", "editor.done", w("Close Ordering", "أغلق «الطلب»"), w("Tap Done again.", "اضغط «تم» مرة أخرى."), { appears: "part.order-modes", screen: "pages" }),
    publishPage(),
  ],
  done: published,
};
