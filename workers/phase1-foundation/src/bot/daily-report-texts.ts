// Owns the words only the daily report uses; the rest are the words of the answers about sales (texts.ts reportText).
import { clock } from "./texts";

const DAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

export const dailyText = {
  /** "يوم الأربعاء 30/12" */
  day: (weekday: number, date: string) => `يوم ${DAYS[weekday]!} ${date}`,
  title: (day: string) => `تقرير ${day}:`,
  soFar: (day: string) => `${day} لحد دلوقتي`,
  thatDay: "في اليوم ده",
  /** `hour`: a day still going is compared up to the end of its last full hour. */
  weekBefore: (hour: number | null) => `نفس اليوم الأسبوع اللي فات${hour === null ? "" : ` (المقارنة لحد الساعة ${clock(hour * 60)})`}`,
  soldOut: (n: number) => `أصناف خلصانة يومين ورا بعض أو أكتر (${n}):`,
} as const;
