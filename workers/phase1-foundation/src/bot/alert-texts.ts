// Owns the words of the message about orders still stopped and about what ends tomorrow (alerts.ts), in Egyptian Arabic.
import { dailyText } from "./daily-report-texts";
import { noticeText } from "./notice-texts";
import { reportText } from "./texts";

const { at } = noticeText;

export const alertText = {
  /** `names`: "كل الطلبات", or each order type with "و" between them. */
  stopped: (names: string, since: string) => `⏸ لسه واقف: ${names}، من ${since}. ومش هيرجع غير لما تفتحه.`,
  today: "النهارده",
  yesterday: "امبارح",
  since: (day: string, minute: number) => `${day} الساعة ${at(minute)}`,
  and: " و",
  /** `day`: tomorrow, as its week day and "1/1". */
  ending: (day: string) => `⏳ بيخلص بكرة، ${day}:`,
  day: dailyText.day,
  offer: (name: string) => `عرض "${name}"`,
  menu: (name: string) => `منيو خاص "${name}"`,
  line: (what: string, when: string) => `• ${what}: ${when}`,
  lastDay: "آخر يوم بكرة",
  lastDayUntil: (minute: number, nextDay: boolean) => `آخر يوم بكرة، لحد الساعة ${at(minute)}${nextDay && minute ? " بعد نص الليل" : ""}`,
  endsAt: (minute: number) => `بكرة الساعة ${at(minute)}`,
  more: reportText.more,
  open: "▶️ رجّع الطلبات",
} as const;
