// Pager devices (screens/pager-devices.tsx): connecting this phone, the test ring, counter mode and the number of tables.
import type { Topic } from "../types";
import { go, saving, step, w, worksNow } from "./steps";
import { blockedOrNoApp } from "./alerts";

const onScreen = { screen: "pager-devices" } as const;
const toPager = (appears: Parameters<typeof go>[1]) => go("pager-devices", appears, w("Open Pager devices", "افتح «أجهزة الاستدعاء»"),
  w("Tap Pager devices.", "دوس «أجهزة الاستدعاء»."));

export const connectPhone: Topic = {
  id: "pager",
  title: w("Connect this phone for orders", "وصّل الموبايل ده يستقبل الطلبات"),
  missing: blockedOrNoApp("pager", w("On iPhone, alerts work only from the Home Screen app.", "على الآيفون، التنبيهات بتشتغل من تطبيق الشاشة الرئيسية بس.")),
  steps: [
    toPager("pager.test"),
    step("see", "pager.connect", w("Connect this phone", "وصّل الموبايل"), w("Tap Connect this device.", "دوس «ربط هذا الجهاز»."), { ...onScreen,
      appears: "pager.connected", fine: w("If the phone asks about notifications, tap Allow.", "لو الموبايل سأل عن الإشعارات، دوس سماح.") }),
    step("tap", "pager.test", w("Send a test ring", "جرّب الجرس"), w("Tap Send test ring.", "دوس «إرسال جرس تجريبي»."), { ...onScreen,
      next: w("Did the phone ring? Then tap Next.", "الموبايل رن؟ دوس «التالي»."),
      careful: w("Turn the volume up.", "علّي الصوت.") }),
  ],
  done: worksNow(w("This phone rings for new orders", "الموبايل ده بيرن للطلبات الجديدة")),
};

export const counterMode: Topic = {
  id: "counter-mode",
  title: w("Keep the ring on (counter mode)", "الجرس يفضل شغال (وضع الكاونتر)"),
  steps: [
    toPager("pager.test"),
    step("see", "pager.counter", w("Turn on counter mode", "شغّل وضع الكاونتر"), w("Tap Turn on counter mode.", "دوس «تشغيل وضع الكاونتر»."), { ...onScreen,
      appears: "pager.counter-on", note: w("For this phone only", "للموبايل ده بس"),
      careful: w("Keep the app open. If it is closed, you get one normal notification.", "سيب التطبيق مفتوح. لو اتقفل، بيوصلك إشعار عادي مرة واحدة.") }),
  ],
  done: worksNow(w("Counter mode is on. Keep this app open", "وضع الكاونتر شغال. سيب التطبيق مفتوح")),
};

export const tableCount: Topic = {
  id: "table-count",
  title: w("Number of tables", "عدد الطاولات"),
  steps: [
    // The order limits load above the table box: waiting for them keeps the box from moving once it is lit.
    toPager("pager.limits"),
    step("fill", "pager.tables", w("Type the number", "اكتب العدد"), w("Type how many tables you have.", "اكتب عندك كام طاولة."),
      { ...onScreen, shot: { value: "12" }, fine: w("Leave it empty for no limit.", "سيبها فاضية يعني من غير حد.") }),
    step("done", "pager.tables-save", w("Save it", "احفظ"), w("Tap Save.", "دوس «حفظ»."), { ...onScreen, ...saving,
      note: w("Table orders follow it right away", "طلبات الطاولات هتمشي عليه على طول") }),
  ],
  done: worksNow(w("Saved. Guests order for these tables", "اتحفظ. العملاء يطلبوا للطاولات دي")),
};
