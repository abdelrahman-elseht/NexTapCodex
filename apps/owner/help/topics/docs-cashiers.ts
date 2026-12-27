// Documents of the cashier, cashier-phone and pager lessons (cashiers.ts, pager.ts).
import type { HelpDoc, Need } from "../types";
import { addCashier, cashierMode, cashierOff, changePin, counterPhoneOff, waiterTables } from "./cashiers";
import { fromLesson } from "./from-lesson";
import { ORDERS } from "./needs";
import { connectPhone, counterMode, tableCount, waiterLink } from "./pager";
import { onePhoneRings, w } from "./steps";

const OWNER: Need = { ...ORDERS, owner: true };
/** The waiter page comes with the Menu plan, before live orders do. */
const WAITER_PAGE: Need = { feature: "waiterScan", store: true };
/** Waiter tables are the top plan's (screens/loyalty.tsx); the number of tables comes with the pager (ORDERS, pager-devices.tsx). */
const TABLES: Need = { feature: "staffExtras", store: true };

export const cashiersDoc: HelpDoc = {
  id: "cashiers", screen: "loyalty", need: OWNER, related: "cashier-prices", lesson: addCashier.id,
  title: addCashier.title,
  job: w("add a cashier", "أضيف كاشير"),
  words: w("add cashier manager waiter staff employee worker new person pin password", "اضافة كاشير مدير ويتر نادل جرسون موظف عامل جديد رقم سري باسورد"),
  steps: fromLesson(addCashier, {
    1: { line: w("Without stamps, the screen that opens is called Cashier phone.", "بدون أختام، يكون اسم الشاشة التي تفتح «هاتف الكاشير».") },
    7: { tips: [{ ...w("Add at least one manager: a manager's PIN takes a phone out of cashier mode.", "أضف مديرًا واحدًا على الأقل: رقمه السري يُخرج الهاتف من وضع الكاشير.") },
      { ...w("A waiter is a cashier with tables. Add them, then set their tables.", "النادل كاشير له طاولات. أضفه، ثم حدد طاولاته."), need: TABLES }] },
  }),
};

export const cashierDocs: HelpDoc[] = [
  {
    id: "cashier-mode", screen: "loyalty", need: OWNER, lesson: cashierMode.id,
    title: cashierMode.title,
    job: w("turn a phone into a cashier phone", "أجعل الهاتف للكاشير"),
    words: w("cashier mode lock phone counter staff phone hide menu", "وضع الكاشير قفل الهاتف موبايل كاونتر موبايل الموظف اخفاء"),
    steps: fromLesson(cashierMode, {
      3: { line: w("It is greyed out until you add a manager.", "يبقى الزر باهتًا حتى تضيف مديرًا.") },
      4: { careful: [onePhoneRings] },
    }),
  },
  {
    id: "change-pin", screen: "loyalty", need: OWNER, lesson: changePin.id,
    title: changePin.title,
    words: w("change pin password forgot new code locked cashier waiter manager", "تغيير رقم سري باسورد نسي الرقم جديد مقفول كاشير ويتر نادل مدير"),
    steps: fromLesson(changePin),
  },
  {
    id: "cashier-off", screen: "loyalty", need: OWNER, lesson: cashierOff.id,
    title: cashierOff.title,
    words: w("turn off on stop remove delete fire cashier waiter left staff employee", "ايقاف تشغيل وقف مسح حذف كاشير ويتر نادل مشي موظف"),
    steps: fromLesson(cashierOff, { 4: { tips: [w("There is no delete: a person turned off stays under Turned off.", "لا يوجد حذف: من تُوقفه يظل تحت «المتوقفون».")] } }),
  },
  {
    id: "waiter-tables", screen: "loyalty", need: { ...TABLES, owner: true }, lesson: waiterTables.id,
    title: waiterTables.title,
    words: w("waiter tables section zone which tables ring", "ويتر نادل جرسون طاولات ترابيزات قسم منطقة"),
    steps: fromLesson(waiterTables),
  },
  {
    id: "counter-phone-off", screen: "loyalty", need: OWNER, lesson: counterPhoneOff.id,
    title: counterPhoneOff.title,
    words: w("turn off counter cashier phone mode remotely lost phone forgot manager pin", "ايقاف موبايل هاتف الكاشير وضع الكاشير ضاع الهاتف نسيت رقم المدير"),
    steps: fromLesson(counterPhoneOff),
  },
];

export const pagerDoc: HelpDoc = {
  id: "pager", screen: "orders", need: ORDERS, related: "no-ring", lesson: connectPhone.id,
  title: connectPhone.title,
  job: w("connect a phone for orders", "أربط هاتفًا لاستقبال الطلبات"),
  words: w("connect phone device pager notification allow block test ring waiter", "ربط موبايل تليفون هاتف جهاز استدعاء اشعارات سماح حظر جرس تجريبي ويتر نادل"),
  steps: fromLesson(connectPhone, {
    2: {
      platforms: [
        { device: "iphone", how: w("Works only in the app opened from the Home Screen icon, on iOS 16.4 or newer.", "يعمل فقط في التطبيق المفتوح من أيقونة الشاشة الرئيسية، على iOS 16.4 أو أحدث.") },
        { device: "android", how: w("Works in Chrome and in the Home Screen app.", "يعمل في كروم وفي تطبيق الشاشة الرئيسية.") },
        { device: "samsung", how: w("Works the same as Chrome.", "يعمل مثل كروم.") },
        { device: "computer", how: w("Click Allow in the box near the address bar. Rings come only while the browser is running.", "اضغط «سماح» في المربع بجانب شريط العنوان. يصل الرنين فقط والمتصفح يعمل.") },
        { device: "mac", how: w("Click Allow. Rings come only while Safari or the Dock app is running.", "اضغط «سماح». يصل الرنين فقط وسفاري أو تطبيق Dock يعمل.") },
      ],
      careful: [w("If you tapped Block by mistake, the button cannot ask again. Turn notifications back on in the phone's settings: see Allow notifications on a phone.", "إذا ضغطت «حظر» بالخطأ فلن يسألك الزر مرة أخرى. شغّل الإشعارات من إعدادات الهاتف: راجع «السماح بالإشعارات على الهاتف».")],
      tips: [{ ...w("Connect every phone that should get orders. Each phone is connected on its own.", "اربط كل هاتف يجب أن يستقبل الطلبات. كل هاتف على حدة."), need: { feature: "staffExtras" } }],
    },
  }),
};

export const waiterLinkDoc: HelpDoc = {
  id: "waiter-link", screen: "orders", need: WAITER_PAGE, aside: true, lesson: waiterLink.id,
  title: waiterLink.title,
  job: w("give the waiter page to a waiter", "مشاركة صفحة النادل مع النادل"),
  words: w("waiter page link qr code send copy scan order share ويتر جرسون نادل لينك رابط صفحة كود QR انسخ ابعت مسح", "ويتر جرسون نادل لينك رابط صفحة كود QR انسخ ابعت مسح طلب"),
  steps: fromLesson(waiterLink),
};

export const ringDoc: HelpDoc = {
  id: "ring", screen: "orders", need: ORDERS, related: "no-ring", lesson: counterMode.id,
  title: counterMode.title,
  words: w("ring sound bell loud notification counter mode volume silent", "جرس رنة رنين صوت اشعار عالي وضع الكاونتر مش بيرن ساكت"),
  steps: fromLesson(counterMode, {
    4: {
      careful: [
        w("After the app is closed and opened again, the phone needs one tap before it can play sound: tap Turn on ring.", "بعد إغلاق التطبيق وفتحه مرة أخرى يحتاج الهاتف إلى لمسة قبل إصدار الصوت: اضغط «تشغيل الرنين»."),
        w("Turn the volume up. On iPhone the ring uses the media volume: press volume up while it rings.", "ارفع الصوت. في الآيفون تستخدم الرنة صوت الوسائط: ارفع الصوت أثناء الرنين."),
      ],
      tips: [
        w("A new order rings again and again until you tap it.", "يستمر الرنين للطلب الجديد حتى تضغط عليه."),
        w("Keep the phone on its charger: the screen stays on while the app is open.", "اترك الهاتف على الشاحن: تبقى الشاشة مضاءة ما دام التطبيق مفتوحًا."),
      ],
    },
  }),
};

export const tableDoc: HelpDoc = {
  id: "table-count", screen: "orders", need: ORDERS, lesson: tableCount.id,
  title: tableCount.title,
  words: w("number of tables count how many table limit", "عدد الطاولات الترابيزات كام طاولة حد"),
  steps: fromLesson(tableCount, { 1: { careful: [w("Tables show only when your page takes table orders.", "تظهر «الطاولات» فقط إذا كانت صفحتك تستقبل طلبات الطاولات.")] } }),
};
