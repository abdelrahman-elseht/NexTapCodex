// Pager devices (screens/pager-devices.tsx): connecting this phone and the test ring on its Phones tab; counter mode and the
// number of tables are lines on its Order settings tab.
import type { Topic } from "../types";
import { go, saving, step, w, worksNow } from "./steps";
import { blockedOrNoApp } from "./alerts";
import { pagerName } from "../../pager-name";
import type { Anchor } from "../anchors";

const onScreen = { screen: "pager-devices" } as const;
const toPager = () => go("pager-devices", "pager.tabs", w(`Open ${pagerName.en}`, `افتح «${pagerName.ar}»`),
  w(`Tap ${pagerName.en}.`, `دوس «${pagerName.ar}».`));
/** Order settings, then one of its lines; done when `appears` shows. */
const toLine = (line: Anchor, appears: Anchor, name: Parameters<typeof w>, say: Parameters<typeof w>) => [
  step("see", "pager.tab-settings", w("Order settings", "إعدادات الطلبات"), w("Tap Order settings.", "دوس «إعدادات الطلبات»."), { ...onScreen, appears: line }),
  step("see", line, w(...name), w(...say), { ...onScreen, appears }),
];

export const connectPhone: Topic = {
  id: "pager",
  title: w("Connect this phone for orders", "وصّل الموبايل ده يستقبل الطلبات"),
  missing: blockedOrNoApp("pager", w("On iPhone, alerts work only from the Home Screen app.", "على الآيفون، التنبيهات بتشتغل من تطبيق الشاشة الرئيسية بس.")),
  steps: [
    toPager(),
    step("see", "pager.connect", w("Connect this phone", "وصّل الموبايل"), w("Tap Connect this phone.", "دوس «ربط هذا الهاتف»."), { ...onScreen,
      appears: "pager.connected", fine: w("If the phone asks about notifications, tap Allow.", "لو الموبايل سأل عن الإشعارات، دوس سماح.") }),
    step("tap", "pager.test", w("Send a test ring", "جرّب الجرس"), w("Tap Send a test ring.", "دوس «إرسال جرس تجريبي»."), { ...onScreen,
      next: w("Did the phone ring? Then tap Next.", "الموبايل رن؟ دوس «التالي»."),
      careful: w("Turn the volume up.", "علّي الصوت.") }),
  ],
  done: worksNow(w("This phone rings for new orders", "الموبايل ده بيرن للطلبات الجديدة")),
};

export const counterMode: Topic = {
  id: "counter-mode",
  title: w("Keep the ring on (counter mode)", "الجرس يفضل شغال (وضع الكاونتر)"),
  steps: [
    toPager(),
    ...toLine("pager.line-counter", "pager.counter", ["Counter mode", "وضع الكاونتر"], ["Tap Counter mode.", "دوس «وضع الكاونتر»."]),
    step("see", "pager.counter", w("Turn on counter mode", "شغّل وضع الكاونتر"), w("Tap Turn on counter mode.", "دوس «تشغيل وضع الكاونتر»."), { ...onScreen,
      appears: "pager.counter-on", note: w("For this phone only", "للموبايل ده بس"),
      careful: w("Keep the app open. If it is closed, you get one normal notification.", "سيب التطبيق مفتوح. لو اتقفل، بيوصلك إشعار عادي مرة واحدة.") }),
  ],
  done: worksNow(w("Counter mode is on. Keep this app open", "وضع الكاونتر شغال. سيب التطبيق مفتوح")),
};

/** The waiter page's link and QR code, given to a waiter (waiter-link.tsx). Shown only where the page takes table orders. */
export const waiterLink: Topic = {
  id: "waiter-link",
  title: w("Give the waiter page to a waiter", "ابعت صفحة النادل للويتر"),
  steps: [
    toPager(),
    step("see", "pager.waiter", w("Open Waiter page", "افتح «صفحة النادل»"), w("Tap Waiter page.", "دوس «صفحة النادل»."), { ...onScreen,
      appears: "pager.waiter-copy", fine: w("This line shows only when your page takes table orders.", "السطر ده بيظهر بس لو صفحتك بتاخد طلبات على الطاولات.") }),
    step("read", "pager.waiter-qr", w("Look at the code and the link", "بص على الكود واللينك"), w("The waiter scans this code. Tap Next.", "النادل بيمسح الكود ده. دوس «التالي»."), { ...onScreen,
      fine: w("The waiter can also open the link. There is no sign-in.", "النادل يقدر يفتح اللينك كمان. مفيش تسجيل دخول.") }),
    step("tap", "pager.waiter-copy", w("Copy the link", "انسخ اللينك"), w("Tap Copy link.", "دوس «نسخ الرابط»."), { ...onScreen,
      next: w("Send it to the waiter, then tap Next.", "ابعته للنادل، وبعدين دوس «التالي»."),
      careful: w("Anyone with this link can open the waiter page. Give it only to your waiters.", "أي حد معاه اللينك يقدر يفتح صفحة النادل. ابعته لنوابك بس."),
    }),
  ],
};

export const tableCount: Topic = {
  id: "table-count",
  title: w("Number of tables", "عدد الطاولات"),
  steps: [
    toPager(),
    ...toLine("pager.line-tables", "pager.tables", ["Tables", "الطاولات"], ["Tap Tables.", "دوس «الطاولات»."]),
    step("fill", "pager.tables", w("Type the number", "اكتب العدد"), w("Type how many tables you have.", "اكتب عندك كام طاولة."),
      { ...onScreen, shot: { value: "12" }, fine: w("Leave it empty for no limit.", "سيبها فاضية يعني من غير حد.") }),
    step("done", "pager.tables-save", w("Save it", "احفظ"), w("Tap Save.", "دوس «حفظ»."), { ...onScreen, ...saving,
      note: w("Table orders follow it right away", "طلبات الطاولات هتمشي عليه على طول") }),
  ],
  done: worksNow(w("Saved. Guests order for these tables", "اتحفظ. العملاء يطلبوا للطاولات دي")),
};
