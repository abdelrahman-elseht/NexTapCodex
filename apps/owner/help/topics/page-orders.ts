// Order types and charges: both are parts of the cart tab of the page preview, saved to the draft and published with it.
// Changing the currency converts nothing, which is said before the change.
import type { Topic } from "../types";
import { goPages, look, openPart, publishPage, published, saveWindow } from "./steps";

export const orderTypes: Topic = {
  id: "order-types",
  title: { en: "Choose how guests get their order", ar: "اختيار طريقة استلام الطلب" },
  steps: [
    goPages(),
    { ...openPart("order-modes", "order.types", { en: "Open order types", ar: "افتح أنواع الطلب" },
      { en: "Tap Edit on the box where guests choose pickup or delivery.", ar: "دوس «تعديل» على المربع اللي العميل بيختار منه طريقة الاستلام." }),
      line: { en: "It is under the cart icon, at the bottom of your page.", ar: "هتلاقيه في السلة، تحت في صفحتك." } },
    look("order.types", { en: "Turn types on or off", ar: "شغّل أو وقّف الأنواع" },
      { en: "Turn On-site, Pickup or Delivery on or off, then tap Next.", ar: "شغّل أو وقّف «في المكان» أو «استلام» أو «توصيل»، وبعدين دوس «التالي»." },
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
      { en: "Tap Edit at the top of the totals box.", ar: "دوس «تعديل» فوق في مربع الإجمالي." }),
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
