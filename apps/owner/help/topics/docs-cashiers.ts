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
  words: w("add cashier manager waiter staff employee worker new person pin password", "اضافة كاشير مدير ويتر جرسون موظف عامل جديد رقم سري باسورد"),
  steps: fromLesson(addCashier, {
    1: { line: w("Without stamps, the screen that opens is called Cashier phone.", "من غير أختام، الشاشة اللي بتفتح اسمها «هاتف الكاشير».") },
    6: { tips: [{ ...w("Add at least one manager: a manager's PIN takes a phone out of cashier mode.", "ضيف مدير واحد على الأقل: رقم المدير بيطلّع الموبايل من وضع الكاشير.") },
      { ...w("A waiter is a cashier with tables. Add them, then set their tables.", "الويتر هو كاشير ليه طاولات. ضيفه، وبعدين حدد طاولاته."), need: TABLES }] },
  }),
};

export const cashierDocs: HelpDoc[] = [
  {
    id: "cashier-mode", screen: "loyalty", need: OWNER, lesson: cashierMode.id,
    title: cashierMode.title,
    job: w("turn a phone into a cashier phone", "أخلي الموبايل ده للكاشير"),
    words: w("cashier mode lock phone counter staff phone hide menu", "وضع الكاشير قفل الموبايل كاونتر موبايل الموظف اخفاء"),
    steps: fromLesson(cashierMode, { 2: { careful: [onePhoneRings] } }),
  },
  {
    id: "change-pin", screen: "loyalty", need: OWNER, lesson: changePin.id,
    title: changePin.title,
    words: w("change pin password forgot new code locked cashier waiter manager", "تغيير رقم سري باسورد نسي الرقم جديد مقفول كاشير ويتر مدير"),
    steps: fromLesson(changePin),
  },
  {
    id: "cashier-off", screen: "loyalty", need: OWNER, lesson: cashierOff.id,
    title: cashierOff.title,
    words: w("turn off on stop remove delete fire cashier waiter left staff employee", "ايقاف تشغيل وقف مسح حذف كاشير ويتر مشي موظف"),
    steps: fromLesson(cashierOff, { 4: { tips: [w("There is no delete: a person turned off stays under Turned off.", "لا يوجد حذف: من يتوقف يظل تحت «المتوقفون».")] } }),
  },
  {
    id: "waiter-tables", screen: "loyalty", need: { ...TABLES, owner: true }, lesson: waiterTables.id,
    title: waiterTables.title,
    words: w("waiter tables section zone which tables ring", "ويتر جرسون طاولات ترابيزات قسم منطقة"),
    steps: fromLesson(waiterTables),
  },
  {
    id: "counter-phone-off", screen: "loyalty", need: OWNER, lesson: counterPhoneOff.id,
    title: counterPhoneOff.title,
    words: w("turn off counter phone cashier mode remotely lost phone forgot manager pin", "ايقاف موبايل الكاشير وضع الكاشير ضاع الموبايل نسيت رقم المدير"),
    steps: fromLesson(counterPhoneOff),
  },
];

export const pagerDoc: HelpDoc = {
  id: "pager", screen: "orders", need: ORDERS, related: "no-ring", lesson: connectPhone.id,
  title: connectPhone.title,
  job: w("connect a phone for orders", "أوصّل موبايل يستقبل الطلبات"),
  words: w("connect phone device pager notification allow block test ring waiter", "ربط موبايل تليفون جهاز استدعاء اشعارات سماح حظر جرس تجريبي ويتر"),
  steps: fromLesson(connectPhone, {
    2: {
      platforms: [
        { device: "iphone", how: w("Works only in the app opened from the Home Screen icon, on iOS 16.4 or newer.", "بيشتغل بس في التطبيق المفتوح من أيقونة الشاشة الرئيسية، على iOS 16.4 أو أحدث.") },
        { device: "android", how: w("Works in Chrome and in the Home Screen app.", "بيشتغل في كروم وفي تطبيق الشاشة الرئيسية.") },
        { device: "samsung", how: w("Works the same as Chrome.", "بيشتغل زي كروم.") },
        { device: "computer", how: w("Click Allow in the box near the address bar. Rings come only while the browser is running.", "دوس سماح في المربع اللي جنب شريط العنوان. الرنة بتوصل بس والمتصفح شغال.") },
        { device: "mac", how: w("Click Allow. Rings come only while Safari or the Dock app is running.", "دوس سماح. الرنة بتوصل بس وسفاري أو تطبيق Dock شغال.") },
      ],
      careful: [w("If you tapped Block by mistake, the button cannot ask again. Turn notifications back on in the phone's settings: see Allow notifications on a phone.", "لو دوست حظر بالغلط، الزرار مش هيقدر يسأل تاني. شغّل الإشعارات من إعدادات الموبايل: بص على «اسمح بالإشعارات على موبايل».")],
      tips: [{ ...w("Connect every phone that should get orders. Each phone is connected on its own.", "وصّل كل موبايل المفروض يستقبل الطلبات. كل موبايل لوحده."), need: { feature: "staffExtras" } }],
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
  words: w("ring sound bell loud notification counter mode volume silent", "جرس رنة صوت اشعار عالي وضع الكاونتر مش بيرن ساكت"),
  steps: fromLesson(counterMode, {
    2: {
      careful: [
        w("After the app is closed and opened again, the phone needs one tap before it can play sound: tap Turn on ring.", "بعد ما التطبيق يتقفل ويتفتح تاني، الموبايل محتاج لمسة قبل ما يطلع صوت: دوس «تشغيل الرنين»."),
        w("Turn the volume up. On iPhone the ring uses the media volume: press volume up while it rings.", "علّي الصوت. في الآيفون الرنة على صوت الميديا: دوس رفع الصوت وهو بيرن."),
      ],
      tips: [
        w("A new order rings again and again until you tap it.", "الطلب الجديد بيفضل يرن لحد ما تدوس عليه."),
        w("Keep the phone on its charger: the screen stays on while the app is open.", "سيب الموبايل على الشاحن: الشاشة بتفضل منورة والتطبيق مفتوح."),
      ],
    },
  }),
};

export const tableDoc: HelpDoc = {
  id: "table-count", screen: "orders", need: ORDERS, lesson: tableCount.id,
  title: tableCount.title,
  words: w("number of tables count how many table limit", "عدد الطاولات الترابيزات كام طاولة حد"),
  steps: fromLesson(tableCount, { 1: { careful: [w("Tables show only when your page takes table orders.", "الطاولات بتظهر بس لو صفحتك بتاخد طلبات على الطاولات.")] } }),
};
