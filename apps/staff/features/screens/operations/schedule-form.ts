/** Staff schedule editor times: people pick dates and times in the page's time zone; the API stores UTC instants. Pure helpers, no requests. */
import { localInputToUtc, utcOffsetAt, utcToLocalInput } from "@/apps/shared/schedule-time";
import type { StaffLocale } from "../../staff-labels";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** "2026-12-08" → "2026-12-09" (calendar arithmetic only, no time zone). */
export function nextDay(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}
function previousDay(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

export type DatedTimes = { startsAtUtc: string; endsAtUtc: string; localStart?: string; localEnd?: string; selectedUtcOffset?: string };

/**
 * What the save request carries for a dated schedule (offer, announcement, open/closed dates).
 * All day: start and end are the first and last day (inclusive); the schedule runs from the first day's midnight to the midnight after the last day.
 * Otherwise: start and end are local date-times. Returns a plain-language problem instead when something is missing or out of order.
 */
export function datedTimes(input: { allDay: boolean; start: string; end: string; timezone: string }, locale: StaffLocale): DatedTimes | { problem: string } {
  const ar = locale === "ar";
  if (!input.start || !input.end) return { problem: ar ? "اختر وقت البدء ووقت الانتهاء." : "Choose when it starts and when it ends." };
  if (input.allDay) {
    if (!DAY.test(input.start) || !DAY.test(input.end)) return { problem: ar ? "اختر اليوم الأول واليوم الأخير." : "Choose the first and last day." };
    if (input.end < input.start) return { problem: ar ? "يجب ألا يسبق اليوم الأخير اليوم الأول." : "The last day can't be before the first day." };
    const startsAtUtc = localInputToUtc(`${input.start}T00:00`, input.timezone);
    const endsAtUtc = localInputToUtc(`${nextDay(input.end)}T00:00`, input.timezone);
    const selectedUtcOffset = startsAtUtc ? utcOffsetAt(startsAtUtc, input.timezone) : "";
    if (!startsAtUtc || !endsAtUtc || !selectedUtcOffset) return { problem: ar ? "تعذر قراءة المنطقة الزمنية." : "The time zone couldn't be read. Check its name." };
    return { startsAtUtc, endsAtUtc, localStart: "00:00", localEnd: "00:00", selectedUtcOffset };
  }
  const startsAtUtc = localInputToUtc(input.start, input.timezone);
  const endsAtUtc = localInputToUtc(input.end, input.timezone);
  if (!startsAtUtc || !endsAtUtc) return { problem: ar ? "تعذر قراءة الوقت أو المنطقة الزمنية." : "The time or the time zone couldn't be read." };
  if (Date.parse(endsAtUtc) <= Date.parse(startsAtUtc)) return { problem: ar ? "يجب أن يكون الانتهاء بعد البدء." : "The end has to be after the start." };
  return { startsAtUtc, endsAtUtc };
}

/** A saved schedule's times as the editor shows them: days for all-day schedules (last day inclusive), local date-times otherwise. */
export function datedFormValues(record: { allDay: boolean; startsAtUtc: string | null; endsAtUtc: string | null; timezone: string }): { start: string; end: string } {
  const start = utcToLocalInput(record.startsAtUtc, record.timezone);
  const end = utcToLocalInput(record.endsAtUtc, record.timezone);
  if (!record.allDay) return { start, end };
  const endDay = end.slice(0, 10);
  return { start: start.slice(0, 10), end: endDay && end.endsWith("T00:00") ? previousDay(endDay) : endDay };
}

const needed = {
  weekly_hours: ["at least one open day", "يوم عمل واحد على الأقل"], availability_override: ["open or closed", "مفتوح أو مغلق"],
  offer: ["the offer details", "تفاصيل العرض"], english: ["the announcement in English", "نص الإعلان بالإنجليزية"],
  arabic: ["the announcement in Arabic", "نص الإعلان بالعربية"], timezone: ["the time zone", "المنطقة الزمنية"],
} as const;

/** What keeps Save grey. The browser refuses an empty required field without a word, so each one is named here. */
export function draftMissing(kind: "weekly_hours" | "availability_override" | "announcement" | "offer", draft: string, timezone: string, locale: StaffLocale): string[] {
  const keys: Array<keyof typeof needed> = [];
  if (kind === "announcement") {
    let message: { en?: unknown; ar?: unknown } | undefined;
    try { message = (JSON.parse(draft) as { message?: typeof message } | null)?.message; } catch { message = undefined; }
    const empty = (text: unknown) => typeof text !== "string" || !text.trim();
    if (empty(message?.en)) keys.push("english");
    if (empty(message?.ar)) keys.push("arabic");
  } else if (!draft.trim()) keys.push(kind);
  if (!timezone.trim()) keys.push("timezone");
  return keys.map((key) => needed[key][locale === "ar" ? 1 : 0]);
}
