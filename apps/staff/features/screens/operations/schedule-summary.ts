/** Plain-language summary of a staff schedule record (kind, state and what its draft says). Display only, no requests. */
import type { StaffSchedule } from "../../staff-api";
import { formatStaffDate, type StaffLocale } from "../../staff-labels";
import { arCount, enCount } from "@/apps/shared/plural";

const KINDS = {
  en: { weekly_hours: "Weekly hours", availability_override: "Open or closed for dates", announcement: "Announcement", offer: "Offer" },
  ar: { weekly_hours: "ساعات العمل الأسبوعية", availability_override: "فتح أو إغلاق لفترة", announcement: "إعلان", offer: "عرض" },
} as const;
const STATES = {
  en: { draft: "Draft", scheduled: "Scheduled", active: "Live", cancelled: "Cancelled", completed: "Ended" },
  ar: { draft: "مسودة", scheduled: "مجدول", active: "منشور", cancelled: "ملغى", completed: "انتهى" },
} as const;
const DAYS = {
  en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  ar: ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"],
} as const;

export const scheduleKindLabel = (kind: string, locale: StaffLocale) => (KINDS[locale] as Record<string, string>)[kind] ?? kind;
export const scheduleStateLabel = (state: string, locale: StaffLocale) => (STATES[locale] as Record<string, string>)[state] ?? state;

const time = (minute: number) => minute >= 1440 ? "24:00" : `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);

/** "From … to …" for records that have a date range; null when neither end is set. */
function dateRange(record: Pick<StaffSchedule, "startsAtUtc" | "endsAtUtc"> & { timezone?: string }, locale: StaffLocale): string | null {
  if (!record.startsAtUtc && !record.endsAtUtc) return null;
  const from = formatStaffDate(record.startsAtUtc, locale, record.timezone);
  const to = formatStaffDate(record.endsAtUtc, locale, record.timezone);
  return locale === "ar" ? `من ${from} إلى ${to}` : `From ${from} to ${to}`;
}

/** Lines that say what the schedule does, in the staff member's language. Never raw JSON. */
export function scheduleSummaryLines(record: Pick<StaffSchedule, "kind" | "state" | "draft" | "startsAtUtc" | "endsAtUtc" | "cancelledAt"> & { timezone?: string }, locale: StaffLocale): string[] {
  const ar = locale === "ar";
  const draft = record.draft;
  const lines: string[] = [];
  if (record.kind === "weekly_hours") {
    const entries = (Array.isArray(draft) ? draft : []).filter((entry): entry is { weekday: number; startMinute: number; endMinute: number; allDay?: boolean } =>
      isObject(entry) && Number.isInteger(entry.weekday) && Number(entry.weekday) >= 0 && Number(entry.weekday) <= 6 && (entry.allDay === true || (Number.isFinite(entry.startMinute) && Number.isFinite(entry.endMinute))));
    for (let weekday = 0; weekday < 7; weekday++) {
      const today = entries.filter((entry) => entry.weekday === weekday).sort((a, b) => (a.allDay ? 0 : a.startMinute) - (b.allDay ? 0 : b.startMinute));
      if (!today.length) continue;
      const hours = today.map((entry) => entry.allDay ? (ar ? "طوال اليوم" : "All day") : `${time(entry.startMinute)}–${time(entry.endMinute)}`).join(", ");
      lines.push(`${DAYS[locale][weekday]} ${hours}`);
    }
    if (!lines.length && Array.isArray(draft)) lines.push(ar ? "مغلق طوال الأسبوع" : "Closed all week");
  } else if (record.kind === "availability_override" && isObject(draft) && (draft.state === "open" || draft.state === "closed")) {
    lines.push(draft.state === "open" ? (ar ? "مفتوح" : "Open") : (ar ? "مغلق" : "Closed"));
  } else if (record.kind === "announcement" && isObject(draft) && isObject(draft.message)) {
    const mine = draft.message[locale]; const other = draft.message[ar ? "en" : "ar"];
    const text = typeof mine === "string" && mine.trim() ? mine : typeof other === "string" ? other : "";
    if (text.trim()) lines.push(text.trim());
  } else if (record.kind === "offer" && isObject(draft) && Array.isArray(draft.productIds) && isObject(draft.discount)) {
    const count = draft.productIds.length;
    const products = ar ? arCount(count, ["منتج واحد", "منتجان", "منتجات", "منتجًا"]) : enCount(count, "product");
    const value = Number(draft.discount.value);
    const money = (value / 100).toFixed(2);
    const discount = draft.discount.type === "percent" ? (ar ? `خصم ${value}%` : `${value}% off`)
      : draft.discount.type === "price" ? (ar ? `سعر جديد ${money} ج.م` : `new price ${money} EGP`)
        : (ar ? `خصم ${money} ج.م` : `${money} EGP off`);
    lines.push(`${products} · ${discount}`);
  }
  if (record.kind !== "weekly_hours") { const range = dateRange(record, locale); if (range) lines.push(range); }
  if (record.state === "cancelled" && record.cancelledAt) lines.push(ar ? `أُلغي في ${formatStaffDate(record.cancelledAt, locale, record.timezone)}` : `Cancelled on ${formatStaffDate(record.cancelledAt, locale, record.timezone)}`);
  if (!lines.length) lines.push(ar ? "لا توجد تفاصيل محفوظة." : "No details saved.");
  return lines;
}
