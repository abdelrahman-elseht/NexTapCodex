// Planned changes lessons: plan one, change one, cancel one. What guests get when, as the Worker does it: weekly hours
// and anything starting now show at once, a later start shows by itself; all only on a page that is online
// (screens/schedules.tsx).
import type { Topic } from "../types";
import { busy, done, goPlanned, publishSchedule, saveSchedule, scheduled, step, w, worksNow } from "./steps";

const publish = publishSchedule({
  fine: w("Weekly hours and anything starting now show at once, a later start by itself. Your page must be online.", "ساعات العمل وما يبدأ الآن يظهر فورًا، وما يبدأ لاحقًا يظهر وحده. يجب أن تكون صفحتك منشورة."),
  line: w("A later start shows by itself, up to 5 minutes after its time.", "ما يبدأ لاحقًا يظهر وحده، وقد يتأخر حتى 5 دقائق."),
});

/** Nothing planned yet: the lesson that plans one, then back. */
const nothing: NonNullable<Topic["missing"]> = {
  when: "schedules.empty", offer: "planned-changes",
  title: w("Nothing is planned yet", "لا يوجد شيء مجدول بعد"),
  body: w("Plan one first.", "جدوِل شيئًا أولًا."),
  action: w("Plan one first", "جدوِل أولًا"),
};

export const plannedNew: Topic = {
  id: "planned-changes",
  title: w("Plan hours, a closing date or an announcement", "جدولة مواعيد أو يوم إغلاق أو إعلان"),
  steps: [
    goPlanned(),
    step("see", "schedules.new", w("Start a new one", "ابدأ جدولًا جديدًا"), w("Tap New schedule.", "اضغط «جدول جديد»."),
      { appears: "schedules.form", screen: "schedules" }),
    step("read", "schedules.form", w("Fill it in", "املأ البيانات"), w("Fill in what changes and when, then tap Next.", "املأ ما سيتغير ومتى، ثم اضغط «التالي»."), {
      screen: "schedules", until: "schedules.ready",
      line: w("Schedule type: weekly hours, open or closed for dates, or an announcement.", "«نوع الجدول»: ساعات العمل الأسبوعية، أو مفتوح أو مغلق في تواريخ، أو إعلان."),
      fine: w("Weekly hours have no dates. Next shows when nothing is missing.", "ساعات العمل الأسبوعية بلا تواريخ. يظهر «التالي» عندما لا ينقص شيء."),
    }),
    saveSchedule,
    publish,
  ],
  done: scheduled,
};

export const plannedEdit: Topic = {
  id: "planned-edit",
  title: w("Change a planned change", "تعديل تغيير مجدول"),
  steps: [
    goPlanned(),
    step("see", "schedules.list", w("Open it", "افتحه"), w("Tap Edit on the one to change.", "اضغط «تحرير» بجانب ما تريد تعديله."),
      { appears: "schedules.form", screen: "schedules", line: w("Ended and cancelled ones cannot be changed.", "ما انتهى أو أُلغي لا يمكن تعديله.") }),
    step("read", "schedules.form", w("Change it", "عدّله"), w("Change what you need, then tap Next.", "غيّر ما تريد، ثم اضغط «التالي»."),
      { screen: "schedules", until: "schedules.ready", line: w("Until you publish it again, guests keep what they see now.", "يظل العملاء يرون القديم حتى تنشره مرة أخرى."),
        fine: w("Next shows when nothing is missing.", "يظهر «التالي» عندما لا ينقص شيء.") }),
    saveSchedule,
    publish,
  ],
  done: scheduled,
  missing: nothing,
};

export const plannedCancel: Topic = {
  id: "planned-cancel",
  title: w("Cancel a planned change", "إلغاء تغيير مجدول"),
  steps: [
    goPlanned(),
    step("see", "schedules.list", w("Pick the one to stop", "اختر ما تريد إيقافه"), w("Tap Cancel schedule on the one to stop.", "اضغط «إلغاء الجدول» بجانب ما تريد إيقافه."),
      { appears: "schedules.confirm", screen: "schedules" }),
    done("schedules.confirm", "schedules", w("Confirm", "أكّد"), w("Tap Confirm cancel.", "اضغط «تأكيد الإلغاء»."), {
      careful: w("A cancelled change cannot be brought back. If guests see it, it leaves your page at once.", "ما يُلغى لا يمكن استرجاعه. وإن كان العملاء يرونه، يُزال من صفحتك فورًا."),
      risky: {
        title: w("Tap Confirm cancel.", "اضغط «تأكيد الإلغاء»."),
        lose: w("It cannot be brought back. Guests will not see it.", "لا يمكن استرجاعه، ولن يراه العملاء."),
        keep: w("To keep it, tap Keep schedule.", "للاحتفاظ به، اضغط «الاحتفاظ بالجدول»."),
      },
      busy: busy(w("Cancelling it", "جارٍ الإلغاء"), w("Cancelling…", "جارٍ الإلغاء…")),
      failed: w("Not cancelled. Read why, then try again.", "لم يُلغَ. اقرأ السبب ثم حاول مرة أخرى."),
    }),
  ],
  done: worksNow(w("Cancelled. Guests will not see it", "تم الإلغاء. لن يراه العملاء")),
  missing: nothing,
};
