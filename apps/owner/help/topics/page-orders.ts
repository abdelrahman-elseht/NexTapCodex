// Order types and charges: both live on the Ordering screen under Everything else on Pages (and are parts of the cart on the page), saved to the draft and published with it.
// Changing the currency converts nothing, which is said before the change.
import type { Topic } from "../types";
import { goPages, look, openPart, publishPage, published, saveWindow, step } from "./steps";

export const orderTypes: Topic = {
  id: "order-types",
  title: { en: "Choose how guests get their order", ar: "اختيار طريقة استلام الطلب" },
  steps: [
    goPages(),
    { ...openPart("order-modes", "order.types", { en: "Open ordering", ar: "افتح الطلب" },
      { en: "Tap Ordering.", ar: "دوس «الطلب»." }),
      line: { en: "It is under Everything else.", ar: "هتلاقيه في «كل الباقي»." } },
    look("order.types", { en: "Turn types on or off", ar: "شغّل أو وقّف الأنواع" },
      { en: "Tap a card to turn it on or off, then tap Next.", ar: "دوس على الكارت عشان تشغّله أو توقّفه، وبعدين دوس «التالي»." },
      { line: { en: "When each type takes orders is under Order times.", ar: "مواعيد كل نوع في «مواعيد الطلب»." },
        careful: { en: "Keep at least one on. Some business types offer only some of them.", ar: "لازم واحد على الأقل يفضل شغال. بعض أنواع النشاط فيها بعضهم بس." } }),
    saveWindow,
    publishPage(),
  ],
  done: published,
};

export const orderCharges: Topic = {
  id: "order-charges",
  title: { en: "Delivery fee, tax, service and currency", ar: "التوصيل والضريبة والخدمة والعملة" },
  steps: [
    goPages(),
    openPart("order-modes", "order.types", { en: "Open ordering", ar: "افتح الطلب" },
      { en: "Tap Ordering.", ar: "دوس «الطلب»." }),
    step("see", "ordering.tax", { en: "Open the tax", ar: "افتح الضريبة" },
      { en: "Tap Tax.", ar: "دوس «الضريبة»." },
      { appears: "order.charges", screen: "pages", line: { en: "Delivery price and Table service open the same way.", ar: "«سعر التوصيل» و«خدمة الطاولة» بيتفتحوا بنفس الطريقة." } }),
    look("order.charges", { en: "Add tax or not", ar: "تضيف ضريبة ولا لأ" },
      { en: "Choose No or Yes, then tap Next.", ar: "اختار «لا» أو «نعم»، وبعدين دوس «التالي»." },
      { line: { en: "The bill on top shows what a guest pays.", ar: "الفاتورة اللي فوق بتوريك العميل هيدفع كام." } }),
    look("field.page-currency", { en: "Currency", ar: "العملة" },
      { en: "Tap Currency if yours is wrong, then tap Next.", ar: "دوس «العملة» لو غلط، وبعدين دوس «التالي»." },
      {
        fine: { en: "A new currency does not convert prices: 100 stays 100.", ar: "تغيير العملة مش بيحوّل الأسعار: ١٠٠ بتفضل ١٠٠." },
        careful: { en: "A new currency changes every price's currency on your page, not its number. Check your prices, and amounts written in offer names.", ar: "العملة الجديدة بتتحط على كل أسعار صفحتك من غير ما الأرقام تتغير. راجع أسعارك، والمبالغ المكتوبة في أسامي العروض." },
      }),
    saveWindow,
    publishPage(),
  ],
  done: published,
};
