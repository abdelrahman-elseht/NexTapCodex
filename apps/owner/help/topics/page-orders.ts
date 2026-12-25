// Order types and charges: both are rows under Everything else on Pages (and parts of the cart on the page), saved to the draft and published with it.
// Changing the currency converts nothing, which is said before the change.
import type { Topic } from "../types";
import { goPages, look, openPart, publishPage, published, saveWindow } from "./steps";

export const orderTypes: Topic = {
  id: "order-types",
  title: { en: "Choose how guests get their order", ar: "اختيار طريقة استلام الطلب" },
  steps: [
    goPages(),
    { ...openPart("order-modes", "order.types", { en: "Open order types", ar: "افتح أنواع الطلب" },
      { en: "Tap Order types and times.", ar: "دوس «أنواع الطلب ومواعيدها»." }),
      line: { en: "It is under Everything else.", ar: "هتلاقيه في «كل الباقي»." } },
    look("order.types", { en: "Turn types on or off", ar: "شغّل أو وقّف الأنواع" },
      { en: "Choose when each type takes orders, or Off, then tap Next.", ar: "اختار كل نوع بياخد طلبات إمتى، أو «مقفول»، وبعدين دوس «التالي»." },
      { careful: { en: "Keep at least one on. Some business types offer only some of them.", ar: "لازم واحد على الأقل يفضل شغال. بعض أنواع النشاط فيها بعضهم بس." } }),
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
    openPart("order-charges", "field.page-currency", { en: "Open the totals", ar: "افتح الإجمالي" },
      { en: "Tap Charges and offers.", ar: "دوس «الرسوم والعروض»." }),
    look("field.page-currency", { en: "Currency", ar: "العملة" },
      { en: "Choose your Currency, then tap Next.", ar: "اختار «العملة»، وبعدين دوس «التالي»." },
      {
        fine: { en: "A new currency does not convert prices: 100 stays 100.", ar: "تغيير العملة مش بيحوّل الأسعار: ١٠٠ بتفضل ١٠٠." },
        careful: { en: "A new currency changes every price's currency on your page, not its number. Check your prices, and amounts written in offer names.", ar: "العملة الجديدة بتتحط على كل أسعار صفحتك من غير ما الأرقام تتغير. راجع أسعارك، والمبالغ المكتوبة في أسامي العروض." },
      }),
    look("order.charges", { en: "Tax, service and delivery", ar: "الضريبة والخدمة والتوصيل" },
      { en: "Set your tax and fees, then tap Next.", ar: "حدد الضريبة والرسوم، وبعدين دوس «التالي»." },
      { line: { en: "Leave a box empty if you do not charge it.", ar: "سيب الخانة فاضية لو مش بتاخدها." } }),
    saveWindow,
    publishPage(),
  ],
  done: published,
};
