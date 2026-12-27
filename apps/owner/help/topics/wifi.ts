// Guest Wi-Fi lessons: the network, the details visitors are asked for (they end in Pages, where Publish is), and the
// sign-ups. NexTap turns visitor Wi-Fi on; where the screen says it is not, the lesson says so and stops.
import type { Topic } from "../types";
import { busy, done, fillAndSave, goPages, goTo, publishPage, published, step, w, worksNow } from "./steps";

const openWifi = goTo("wifi", "wifi.network", w("Wi-Fi setup", "إعداد Wi-Fi"));
const locked: NonNullable<Topic["missing"]> = {
  when: "wifi.locked", offer: "",
  title: w("Your plan has no guest Wi-Fi", "خطتك لا تشمل واي فاي العملاء"),
  body: w("To add it, contact NexTap.", "لإضافته، تواصل مع NexTap."),
  action: w("Contact NexTap", "تواصل مع NexTap"),
};

export const wifiNetwork: Topic = {
  id: "wifi",
  title: w("Set up guest Wi-Fi", "إعداد واي فاي العملاء"),
  steps: [
    openWifi,
    fillAndSave("question.screen", w("Type the network", "اكتب الشبكة"),
      w("Type the network name and password, then tap Done.", "اكتب «اسم الشبكة» و«كلمة المرور»، ثم «تم»."),
      { screen: "wifi", fine: w("No password? Tap It has no password.", "بلا كلمة مرور؟ اضغط «الشبكة بلا كلمة مرور».") }),
    goPages(),
    // Your page takes a moment to show its Publish: the lesson waits there instead of going back to Wi-Fi.
    publishPage({ holds: true }),
  ],
  done: published,
  missing: locked,
};

export const wifiDetails: Topic = {
  id: "wifi-details",
  title: w("Ask guests for their details", "طلب بيانات العملاء"),
  steps: [
    openWifi,
    step("see", "wifi.form-switch", w("Turn it on", "شغّله"), w("Turn on Ask guests for their details first.", "شغّل «اطلب بيانات العميل أولًا»."),
      { appears: "wifi.asked", screen: "wifi" }),
    step("see", "wifi.asked", w("Open what you ask", "افتح ما تطلبه"), w("Tap You ask.", "اضغط «تطلب»."), { appears: "wifi.form", screen: "wifi" }),
    fillAndSave("question.screen", w("Add your questions", "أضف أسئلتك"),
      w("Tap Add a question, name it, then tap Done.", "اضغط «إضافة سؤال»، وسمّه، ثم «تم»."), {
        screen: "wifi",
        careful: w("Answers are deleted after the days you choose there, from 1 to 7.", "تُحذف الإجابات بعد المدة التي تختارها هناك، من 1 إلى 7 أيام."),
      }),
    goPages(),
    // Your page takes a moment to show its Publish: the lesson waits there instead of going back to Wi-Fi.
    publishPage({ holds: true }),
  ],
  done: published,
  missing: locked,
};

const openSignups = goTo("leads", "leads.export", w("Wi-Fi sign-ups", "تسجيلات الواي فاي"));
const DAYS = w("Only the days in From and Through are listed, seven at most.", "تظهر فقط الأيام بين «من» و«إلى»، و7 أيام على الأكثر.");
const none: NonNullable<Topic["missing"]> = {
  when: "leads.empty", offer: "",
  title: w("No sign-ups in these days", "لا توجد تسجيلات في هذه الأيام"),
  body: w("Change From and Through to see other days. Only the last 7 days can be picked.", "غيّر «من» و«إلى» لترى أيامًا أخرى. يمكن اختيار آخر 7 أيام فقط."),
  action: w("Done", "تم"),
};

export const signups: Topic = {
  id: "signups",
  title: w("See and download Wi-Fi sign-ups", "رؤية تسجيلات الواي فاي وتنزيلها"),
  steps: [
    openSignups,
    step("read", "leads.list", w("Look at the sign-ups", "اطّلع على التسجيلات"), w("Look at the sign-ups, then tap Next.", "اطّلع على التسجيلات، ثم اضغط «التالي»."),
      { screen: "leads", fine: DAYS }),
    step("tap", "leads.export", w("Download the file", "نزّل الملف"), w("Tap Export CSV.", "اضغط «تصدير CSV»."), {
      screen: "leads",
      next: w("Look in your downloads, then tap Next.", "انظر في التنزيلات، ثم اضغط «التالي»."),
      line: w("The file opens in Excel or Google Sheets.", "يفتح الملف في Excel أو Google Sheets."),
    }),
  ],
  missing: none,
};

export const signupDelete: Topic = {
  id: "signup-delete",
  title: w("Delete a Wi-Fi sign-up", "حذف تسجيل واي فاي"),
  steps: [
    openSignups,
    step("see", "leads.list", w("Pick the sign-up", "اختر التسجيل"), w("Tap Delete next to the sign-up.", "اضغط «حذف» بجانب التسجيل."),
      { appears: "leads.confirm", screen: "leads" }),
    done("leads.confirm", "leads", w("Confirm", "أكّد"), w("Tap Confirm delete.", "اضغط «تأكيد الحذف»."), {
      careful: w("A deleted sign-up cannot be brought back. Download the file first if you need it.", "التسجيل المحذوف لا يمكن استرجاعه. نزّل الملف أولًا إن احتجت إليه."),
      risky: {
        title: w("Tap Confirm delete.", "اضغط «تأكيد الحذف»."),
        lose: w("This sign-up is deleted for good.", "يُحذف هذا التسجيل نهائيًا."),
        keep: w("To keep it, tap Cancel.", "للاحتفاظ به، اضغط «إلغاء»."),
      },
      busy: busy(w("Deleting it", "جارٍ الحذف"), w("Deleting…", "جارٍ الحذف…")),
      failed: w("Not deleted. Read why, then try again.", "لم يُحذف. اقرأ السبب ثم حاول مرة أخرى."),
    }),
  ],
  done: worksNow(w("The sign-up is deleted", "تم حذف التسجيل")),
  missing: none,
};
