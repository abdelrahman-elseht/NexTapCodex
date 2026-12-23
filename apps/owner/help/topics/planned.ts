// Planned changes lessons: plan one, change one, cancel one. What guests get when, as the Worker does it: weekly hours
// show at once, a later start shows by itself, one that starts now waits for the page's publish; all only on a page that
// is online (screens/schedules.tsx).
import type { Topic } from "../types";
import { busy, done, goPlanned, publishSchedule, saveSchedule, scheduled, w, worksNow } from "./steps";

const publish = publishSchedule({
  fine: w("Weekly hours show at once. A later start shows by itself. One starting now needs your page published.", "ساعات العمل بتظهر على طول. اللي ميعاده بعدين بيظهر لوحده. اللي بيبدأ دلوقتي محتاج تنشر صفحتك."),
  line: w("A later start shows by itself, up to 5 minutes after its time, if your page is already online.", "اللي ميعاده بعدين بيظهر لوحده، وممكن يتأخر لحد ٥ دقايق، لو صفحتك منشورة."),
});

/** Nothing planned yet: the lesson that plans one, then back. */
const nothing: NonNullable<Topic["missing"]> = {
  when: "schedules.empty", offer: "planned-changes",
  title: { en: "Nothing is planned yet", ar: "لسه مفيش حاجة مجدولة" },
  body: { en: "Plan one first.", ar: "جدول حاجة الأول." },
  action: { en: "Plan one first", ar: "جدول واحدة الأول" },
};

export const plannedNew: Topic = {
  id: "planned-changes",
  title: { en: "Plan hours, a closing date or an announcement", ar: "جدولة مواعيد أو يوم قفل أو إعلان" },
  steps: [
    goPlanned(),
    {
      kind: "see", anchor: "schedules.new", appears: "schedules.form", screen: "schedules",
      title: { en: "Start a new one", ar: "ابدأ جدول جديد" }, short: { en: "New", ar: "جديد" },
      say: { en: "Tap New schedule.", ar: "دوس «جدول جديد»." },
    },
    {
      kind: "read", anchor: "schedules.form", screen: "schedules",
      title: { en: "Fill it in", ar: "املا التفاصيل" }, short: { en: "Fill it in", ar: "املا" },
      say: { en: "Fill in what changes and when, then tap Next.", ar: "املا إيه اللي هيتغير وإمتى، وبعدين دوس «التالي»." },
      line: { en: "Schedule type: weekly hours, open or closed for dates, or an announcement.", ar: "«نوع الجدول»: مواعيد كل أسبوع، أو مفتوح ومقفول في تواريخ، أو إعلان." },
      fine: { en: "Weekly hours have no dates.", ar: "ساعات العمل الأسبوعية ملهاش تواريخ." },
    },
    saveSchedule,
    publish,
  ],
  done: scheduled,
};

export const plannedEdit: Topic = {
  id: "planned-edit",
  title: { en: "Change a planned change", ar: "تعديل حاجة مجدولة" },
  steps: [
    goPlanned(),
    {
      kind: "see", anchor: "schedules.list", appears: "schedules.form", screen: "schedules",
      title: { en: "Open it", ar: "افتحها" }, short: { en: "Edit", ar: "تحرير" },
      say: { en: "Tap Edit on the one to change.", ar: "دوس «تحرير» جنب اللي عايز تعدله." },
      line: { en: "Ended and cancelled ones cannot be changed.", ar: "اللي انتهى أو اتلغى مش بيتعدل." },
    },
    {
      kind: "read", anchor: "schedules.form", screen: "schedules",
      title: { en: "Change it", ar: "عدّلها" }, short: { en: "Change it", ar: "عدّل" },
      say: { en: "Change what you need, then tap Next.", ar: "غيّر اللي انت عايزه، وبعدين دوس «التالي»." },
      line: { en: "Until you publish it again, guests keep what they see now.", ar: "لحد ما تنشره تاني، العملاء بيفضلوا شايفين القديم." },
    },
    saveSchedule,
    publish,
  ],
  done: scheduled,
  missing: nothing,
};

export const plannedCancel: Topic = {
  id: "planned-cancel",
  title: { en: "Cancel a planned change", ar: "إلغاء حاجة مجدولة" },
  steps: [
    goPlanned(),
    {
      kind: "see", anchor: "schedules.list", appears: "schedules.confirm", screen: "schedules",
      title: { en: "Pick the one to stop", ar: "اختار اللي هتلغيه" }, short: { en: "Pick it", ar: "اختار" },
      say: { en: "Tap Cancel schedule on the one to stop.", ar: "دوس «إلغاء الجدول» جنب اللي عايز توقفه." },
    },
    done("schedules.confirm", "schedules", w("Confirm", "أكّد"), w("Tap Confirm cancel.", "دوس «تأكيد الإلغاء»."), {
      careful: w("A cancelled change cannot be brought back. If guests see it, it leaves your page at once.", "اللي بيتلغي مش بيرجع. ولو العملاء شايفينه، بيتشال من صفحتك على طول."),
      risky: {
        title: w("Tap Confirm cancel.", "دوس «تأكيد الإلغاء»."),
        lose: w("It cannot be brought back. Guests will not see it.", "مش هيرجع تاني، والعملاء مش هيشوفوه."),
        keep: w("To keep it, tap Keep schedule.", "لو عايز تسيبه، دوس «الاحتفاظ بالجدول»."),
      },
      busy: busy(w("Cancelling it", "بيتلغي"), w("Cancelling…", "بيتلغي…")),
      failed: w("Not cancelled. Read why, then try again.", "متلغاش. اقرا السبب وحاول تاني."),
    }),
  ],
  done: worksNow(w("Cancelled. Guests will not see it", "اتلغى. العملاء مش هيشوفوه")),
  missing: nothing,
};
