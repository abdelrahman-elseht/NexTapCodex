// Pager devices (screens/pager-devices.tsx): connecting this phone and the test ring on its Phones tab; counter mode and the
// number of tables are lines on its Order settings tab.
import type { Topic } from "../types";
import { go, saving, step, w, worksNow } from "./steps";
import { blockedOrNoApp } from "./alerts";
import { pagerName } from "../../pager-name";
import type { Anchor } from "../anchors";

const onScreen = { screen: "pager-devices" } as const;
const toPager = () => go("pager-devices", "pager.tabs", w(`Open ${pagerName.en}`, `افتح «${pagerName.ar}»`),
  w(`Tap ${pagerName.en}.`, `اضغط «${pagerName.ar}».`));
const onPhones = { via: { anchor: "pager.tab-phones" as const, say: w("Tap Phones.", "اضغط «الهواتف».") } };
/** Order settings, then one of its lines; done when `appears` shows. */
const toLine = (line: Anchor, appears: Anchor, name: Parameters<typeof w>, say: Parameters<typeof w>) => [
  step("see", "pager.tab-settings", w("Order settings", "إعدادات الطلبات"), w("Tap Order settings.", "اضغط «إعدادات الطلبات»."), { ...onScreen, appears: line }),
  step("see", line, w(...name), w(...say), { ...onScreen, appears }),
];

export const connectPhone: Topic = {
  id: "pager",
  title: w("Connect this phone for orders", "ربط هذا الهاتف لاستقبال الطلبات"),
  missing: [
    ...blockedOrNoApp("pager", w("On iPhone, alerts work only from the Home Screen app.", "على الآيفون تعمل التنبيهات من تطبيق الشاشة الرئيسية فقط.")),
    { when: "pager.one-phone", offer: "", title: w("Your plan rings one phone", "باقتك تشغّل الرنين على هاتف واحد"),
      body: w("Another phone is connected. Remove it first, or change your plan.", "يوجد هاتف آخر مرتبط. أزله أولًا، أو غيّر باقتك."), action: w("Done", "تم") },
  ],
  steps: [
    toPager(),
    step("see", "pager.connect", w("Connect this phone", "ربط الهاتف"), w("Tap Connect this phone.", "اضغط «ربط هذا الهاتف»."), { ...onScreen, ...onPhones,
      appears: "pager.connected", fine: w("If the phone asks about notifications, tap Allow.", "إذا سألك الهاتف عن الإشعارات، اضغط «سماح».") }),
    step("tap", "pager.test", w("Send a test ring", "جرس تجريبي"), w("Tap Send a test ring.", "اضغط «إرسال جرس تجريبي»."), { ...onScreen, ...onPhones,
      next: w("Did the phone ring? Then tap Next.", "هل رنّ الهاتف؟ اضغط «التالي»."),
      careful: w("Turn the volume up.", "ارفع صوت الهاتف.") }),
  ],
  done: worksNow(w("This phone rings for new orders", "يرن هذا الهاتف للطلبات الجديدة")),
};

export const counterMode: Topic = {
  id: "counter-mode",
  title: w("Keep the ring on (counter mode)", "إبقاء الرنين يعمل (وضع الكاونتر)"),
  steps: [
    toPager(),
    ...toLine("pager.line-counter", "pager.counter-card", ["Counter mode", "وضع الكاونتر"], ["Tap Counter mode.", "اضغط «وضع الكاونتر»."]),
    step("see", "pager.counter", w("Turn on counter mode", "تشغيل وضع الكاونتر"), w("Tap Turn on counter mode.", "اضغط «تشغيل وضع الكاونتر»."), { ...onScreen,
      appears: "pager.counter-on", note: w("For this phone only", "لهذا الهاتف فقط"),
      careful: w("Keep the app open. If it is closed, you get one normal notification.", "اترك التطبيق مفتوحًا. إذا أُغلق يصلك إشعار عادي مرة واحدة.") }),
  ],
  done: worksNow(w("Counter mode is on. Keep this app open", "وضع الكاونتر يعمل. اترك التطبيق مفتوحًا")),
};

/** The waiter page's QR code and link, given to a waiter (waiter-link.tsx). The page exists only where the café takes
 *  table orders and its page is published; anywhere else the lesson says so. */
export const waiterLink: Topic = {
  id: "waiter-link",
  title: w("Give the waiter page to a waiter", "مشاركة صفحة النادل"),
  missing: {
    when: "pager.waiter-none", title: w("There is no waiter page yet", "لا توجد صفحة للنادل بعد"),
    body: w("It needs a published page with a menu and table ordering.", "تحتاج إلى صفحة منشورة بها قائمة والطلب داخل المكان."),
  },
  steps: [
    go("pager-devices", "pager.tabs", w(`Open ${pagerName.en}`, `افتح «${pagerName.ar}»`), w(`Tap ${pagerName.en}.`, `اضغط «${pagerName.ar}».`)),
    step("see", "pager.waiter", w("Open Waiter page", "افتح «صفحة النادل»"), w("Tap Waiter page.", "اضغط «صفحة النادل»."), { ...onScreen,
      appears: "pager.waiter-send", via: { anchor: "pager.tab-phones", say: w("Tap Phones.", "اضغط «الهواتف».") } }),
    step("read", "pager.waiter-qr", w("Scan the code", "مسح الرمز"), w("The waiter scans this code with their phone.", "يمسح النادل هذا الرمز بهاتفه."), { ...onScreen,
      fine: w("No sign-in is needed.", "لا يحتاج إلى تسجيل دخول.") }),
    step("read", "pager.waiter-send", w("Or send the link", "أو أرسل الرابط"),
      w("Waiter not with you? Tap Send the link or Copy link.", "النادل ليس بجانبك؟ اضغط «إرسال الرابط» أو «نسخ الرابط»."), { ...onScreen,
        fine: w("Send it to your waiters only.", "أرسله إلى النُدُل فقط."),
        careful: w("Anyone with this link can open the waiter page.", "أي شخص لديه هذا الرابط يمكنه فتح صفحة النادل."),
      }),
  ],
  done: worksNow(w("Your waiter opens it with the code or the link", "يفتح النادل صفحته بالرمز أو بالرابط")),
};

export const tableCount: Topic = {
  id: "table-count",
  title: w("Number of tables", "عدد الطاولات"),
  missing: { when: "pager.no-tables", offer: "", title: w("Your page takes no table orders", "صفحتك لا تستقبل طلبات الطاولات"),
    body: w("The number of tables is used only for table orders.", "عدد الطاولات يُستخدم لطلبات الطاولات فقط."), action: w("Done", "تم") },
  steps: [
    toPager(),
    ...toLine("pager.line-tables", "pager.tables", ["Tables", "الطاولات"], ["Tap Tables.", "اضغط «الطاولات»."]),
    step("fill", "pager.tables", w("Type the number", "اكتب العدد"), w("Type how many tables you have.", "اكتب عدد الطاولات لديك."),
      { ...onScreen, shot: { value: "12" }, fine: w("Leave it empty for no limit.", "اتركه فارغًا إذا لم تُرد حدًّا.") }),
    step("done", "pager.tables-save", w("Save it", "احفظ"), w("Tap Save.", "اضغط «حفظ»."), { ...onScreen, ...saving,
      note: w("Table orders follow it right away", "تتبعه طلبات الطاولات فورًا") }),
  ],
  done: worksNow(w("Saved. Customers order for these tables", "تم الحفظ. يطلب العملاء لهذه الطاولات")),
};
