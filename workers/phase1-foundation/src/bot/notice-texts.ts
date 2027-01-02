// Owns the words about what the bot sends without being asked: the list, a change before and after the yes, and the questions (notice-settings.ts,
// notice-write.ts), in Egyptian Arabic.
import { BUSINESS_DAY_START_HOUR } from "../domain/cafe-day";
import { EVERY_DAY, type NoticeKind, type NoticeSettings } from "./notices";
import { specialText } from "./special-menu-texts";
import { clock } from "./texts";

const names: Record<NoticeKind, string> = { daily_report: "التقرير اليومي", order_waiting: "تنبيه طلب لسه متأكدش بقاله 5 دقايق", orders_stopped: "تنبيه إن الطلبات لسه واقفة",
  offer_ending: "تنبيه عرض أو منيو خاص بيخلص بكرة" };
const short: Record<NoticeKind, string> = { daily_report: "التقرير", order_waiting: "تنبيه الطلب المستني", orders_stopped: "تنبيه الطلبات الواقفة", offer_ending: "تنبيه العروض" };
const at = (minute: number) => minute === 0 ? "12 نص الليل" : minute === 720 ? "12 الضهر" : clock(minute);
const isNight = (minute: number) => minute < BUSINESS_DAY_START_HOUR * 60;
const list = (days: readonly number[]) => days.map((day) => specialText.weekday(day)).join(" و");

function days(weekdays: number): string {
  if (weekdays === EVERY_DAY) return "كل يوم";
  // the week from Saturday
  const order = [6, 0, 1, 2, 3, 4, 5], on = order.filter((day) => weekdays & 1 << day), off = order.filter((day) => !(weekdays & 1 << day));
  return off.length <= 3 ? `كل يوم ما عدا ${list(off)}` : `${list(on)} بس`;
}
const schedule = ({ minute, weekdays }: NoticeSettings) => `${days(weekdays)} الساعة ${at(minute)}${isNight(minute) && weekdays !== EVERY_DAY ? " (بعد ما اليوم يخلص)" : ""}`;
const status = (kind: NoticeKind, settings: NoticeSettings) => !settings.enabled ? "واقف" : kind === "daily_report" ? schedule(settings) : "شغال";

export const noticeText = {
  at,
  /** After linking (linked-account.ts). */
  promise: (report: NoticeSettings) => `وهبعتلك ${names.daily_report} ${schedule(report)}. تقدر تغيّر الميعاد أو توقفه برسالة.`,
  listTitle: "اللي ببعتهولك من غير ما تطلب:",
  entry: (kind: NoticeKind, settings: NoticeSettings) => `• ${names[kind]}: ${kind !== "daily_report" ? status(kind, settings) : settings.enabled ? `شغال، ${schedule(settings)}` : `واقف (كان ${schedule(settings)})`}`,
  listHint: "عايز التقرير في أيام معينة؟ ابعت مثلاً: \"التقرير كل يوم ما عدا الجمعة\".",
  turn: (kind: NoticeKind, on: boolean) => `${on ? "شغّل" : "وقف"} ${short[kind]}`,
  changeHour: "غيّر ساعة التقرير",
  whichHour: "أبعتلك التقرير الساعة كام؟",
  otherHour: "ساعة تانية",
  typeHour: "ابعت الساعة، زي \"10 بالليل\" أو \"9 الصبح\".",
  morningOrNight: (hour: string) => `الساعة ${hour} الصبح ولا بالليل؟`,
  title: "تعديل اللي ببعتهولك:",
  change: (kind: NoticeKind, before: NoticeSettings, after: NoticeSettings) => `• ${names[kind]}: ${status(kind, before)} ← ${status(kind, after)}`,
  sure: "أعدّل؟",
  meanwhile: "الإعدادات اتغيّرت وإحنا بنتكلم. ده التعديل دلوقتي:",
  already: "هو كده فعلاً:",
  done: "تمام، عدّلت:",
  after: (kind: NoticeKind, settings: NoticeSettings) => `• ${names[kind]}: ${status(kind, settings)}`,
  /** `due`, `covers`: a café date as its week day and "30/12". */
  next: (minute: number, due: string, covers: string, soFar: boolean) => `التقرير الجاي الساعة ${at(minute)} ${isNight(minute) ? `بعد ما ${covers} يخلص` : due}، وهيبقى عن ${soFar ? "نفس اليوم لحد وقتها" : covers}.`,
  undone: "تمام، رجّعت الإعدادات زي ما كانت:",
  changedSince: "الإعدادات دي اتغيّرت بعد كده، فمش هرجّعها. ابعت \"التنبيهات\" تشوفها دلوقتي.",
} as const;
