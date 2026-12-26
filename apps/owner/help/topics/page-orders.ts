// Order types, charges and checkout offers: all on the Ordering screen under Everything else on Your page, saved to the draft and
// published with it. Changing the currency converts nothing, which is said before the change.
import type { Topic } from "../types";
import { done, fillAndSave, goPages, onlyYou, openPart, publishPage, published, step, w } from "./steps";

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

export const checkoutOffer: Topic = {
  id: "checkout-offer",
  title: w("Give money off at checkout", "خصم على الطلب عند الدفع"),
  missing: {
    when: "offers.full", offer: "",
    title: w("You have the most offers there can be", "وصلت لأكبر عدد من العروض"),
    body: w("Delete one, then start this again.", "احذف عرضًا، ثم ابدأ من جديد."),
    action: w("Done", "تم"),
  },
  steps: [
    goPages(),
    { ...ordering, line: w("It is under Everything else.", "تجده في «كل الباقي».") },
    step("see", "ordering.offers", w("Open the offers", "افتح العروض"), w("Tap Offers at checkout.", "اضغط «العروض عند الطلب»."),
      { appears: "offers.new", screen: "pages" }),
    step("see", "offers.new", w("Start an offer", "ابدأ عرضًا"), w("Tap New offer.", "اضغط «عرض جديد»."), { appears: "offers.money", screen: "pages" }),
    step("see", "offers.money", w("Choose money off", "اختر الخصم"), w("Tap Money off the order.", "اضغط «خصم على الطلب»."), {
      appears: "offers.editor", screen: "pages",
      line: w("Free delivery and free items are made the same way.", "التوصيل المجاني والمنتجات المجانية تُضاف بالطريقة نفسها."),
    }),
    done("offers.save", "pages", w("Set it and save", "حدده واحفظ"), w("Set how much off, then tap Save offer.", "حدد قيمة الخصم، ثم اضغط «حفظ العرض»."), {
      light: "offers.editor", room: true, shot: { ring: "offers.save" }, ...onlyYou,
      fine: w("For big orders only? Fill On orders from.", "للطلبات الكبيرة فقط؟ املأ «على الطلبات من»."),
      line: w("The bill on top shows what a customer pays.", "الفاتورة في الأعلى توضح ما سيدفعه العميل."),
      careful: w("Another money-off offer may add up with it. The screen asks what should happen.", "قد يجتمع مع خصم آخر. تسألك الشاشة ماذا يحدث."),
    }),
    publishPage({ holds: true }),
  ],
  done: published,
};
