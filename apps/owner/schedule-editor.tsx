// Owns typed owner-facing schedule draft fields; API payloads remain the shared schedule contract.
import { useEffect, useState } from "react";
import { Input } from "@/apps/shared/components/ui/input";
import { OfferFields, type OfferDraft } from "@/apps/shared/offer-fields";

export type OwnerScheduleKind = "weekly_hours" | "availability_override" | "announcement" | "offer";
type Locale = "en" | "ar";
type Interval = { weekday: number; startMinute: number; endMinute: number; allDay: boolean };
type Day = { open: boolean; start: string; end: string };
type Fields = { days: Day[]; override: "open" | "closed"; english: string; arabic: string };

const daysEn = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const daysAr = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const emptyFields = (): Fields => ({ days: daysEn.map(() => ({ open: false, start: "09:00", end: "17:00" })), override: "closed", english: "", arabic: "" });
const minute = (time: string) => { const [hour = 0, min = 0] = time.split(":").map(Number); return hour * 60 + min; };
const clock = (value: number) => `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;

/** The draft of a new schedule of this kind: what its untouched boxes show (the open or closed box shows Closed). */
export function emptyScheduleDraft(kind: OwnerScheduleKind): unknown {
  return kind === "weekly_hours" ? [] : kind === "availability_override" ? { state: emptyFields().override } : {};
}

export function readOwnerScheduleFields(kind: OwnerScheduleKind, value: unknown): Fields {
  const fields = emptyFields();
  if (kind === "weekly_hours" && Array.isArray(value)) for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const row = item as Partial<Interval>;
    if (!Number.isInteger(row.weekday) || row.weekday! < 0 || row.weekday! > 6) continue;
    fields.days[row.weekday!] = { open: true, start: row.allDay ? "00:00" : clock(Number(row.startMinute ?? 540)), end: row.allDay ? "23:59" : clock(Number(row.endMinute ?? 1020)) };
  }
  if (kind === "availability_override" && value && typeof value === "object" && (value as { state?: unknown }).state === "open") fields.override = "open";
  if (kind === "announcement" && value && typeof value === "object") {
    const message = (value as { message?: { en?: unknown; ar?: unknown } }).message;
    fields.english = typeof message?.en === "string" ? message.en : "";
    fields.arabic = typeof message?.ar === "string" ? message.ar : "";
  }
  return fields;
}

/** Builds the draft payload for the non-offer kinds; offers are edited directly through OfferFields. */
export function ownerScheduleDraft(kind: OwnerScheduleKind, fields: Fields, allDay = false): unknown {
  if (kind === "weekly_hours") return fields.days.flatMap((day, weekday) => day.open ? [{ weekday, startMinute: allDay ? 0 : minute(day.start), endMinute: allDay ? 0 : minute(day.end), allDay }] : []);
  if (kind === "availability_override") return { state: fields.override };
  return { message: { en: fields.english, ar: fields.arabic } };
}

export function OwnerScheduleDraftFields({ kind, value, onChange, locale, allDay = false, products = [], disabled = false }: { kind: OwnerScheduleKind; value: unknown; onChange: (value: unknown) => void; locale: Locale; allDay?: boolean; products?: Array<{ id: string; title: string }>; disabled?: boolean }) {
  const ar = locale === "ar";
  const [fields, setFields] = useState(() => readOwnerScheduleFields(kind, value));
  useEffect(() => { setFields(readOwnerScheduleFields(kind, value)); }, [kind, value]);
  const update = (next: Fields) => { setFields(next); if (kind !== "offer") onChange(ownerScheduleDraft(kind, next, allDay)); };
  if (kind === "availability_override") return <label className="grid gap-1.5 text-sm font-medium">{ar ? "حالة التوفر خلال الفترة" : "Availability for this date range"}<select className="h-11 rounded-md border bg-background px-3" aria-label={ar ? "حالة التوفر" : "Availability state"} value={fields.override} onChange={(event) => update({ ...fields, override: event.target.value as Fields["override"] })}><option value="closed">{ar ? "مغلق" : "Closed"}</option><option value="open">{ar ? "مفتوح" : "Open"}</option></select><span className="text-xs font-normal text-muted-foreground">{ar ? "حدد التواريخ؛ ستسري هذه الحالة خلالها." : "Choose the date range; this state applies for that period."}</span></label>;
  if (kind === "announcement") return <div className="grid gap-3"><label className="grid gap-1.5 text-sm font-medium" htmlFor="owner-announcement-en">{ar ? "الإعلان بالإنجليزية" : "Announcement in English"}<Input id="owner-announcement-en" required value={fields.english} onChange={(event) => update({ ...fields, english: event.target.value })} /></label><label className="grid gap-1.5 text-sm font-medium" htmlFor="owner-announcement-ar">{ar ? "الإعلان بالعربية" : "Announcement in Arabic"}<Input id="owner-announcement-ar" required lang="ar" dir="rtl" value={fields.arabic} onChange={(event) => update({ ...fields, arabic: event.target.value })} /></label></div>;
  if (kind === "weekly_hours") return <fieldset className="grid gap-3"><legend className="text-sm font-medium">{ar ? "ساعات العمل الأسبوعية" : "Weekly opening hours"}</legend><div className="grid gap-2">{fields.days.map((day, index) => { const name = (ar ? daysAr : daysEn)[index]!; return <div key={index} className="grid items-center gap-2 rounded-md border p-3 sm:grid-cols-[minmax(7rem,1fr)_auto_minmax(7rem,1fr)_minmax(7rem,1fr)]"><label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={day.open} aria-label={`${name}: ${ar ? "مفتوح" : "Open"}`} onChange={(event) => update({ ...fields, days: fields.days.map((entry, i) => i === index ? { ...entry, open: event.target.checked } : entry) })} />{name}</label><span className="text-xs text-muted-foreground">{day.open ? (ar ? "مفتوح" : "Open") : (ar ? "مغلق" : "Closed")}</span><label className="grid gap-1 text-xs">{ar ? "يفتح" : "Opens"}<Input type="time" aria-label={`${ar ? "يفتح" : "Opens"} ${name}`} disabled={!day.open} value={day.start} onChange={(event) => update({ ...fields, days: fields.days.map((entry, i) => i === index ? { ...entry, start: event.target.value } : entry) })} /></label><label className="grid gap-1 text-xs">{ar ? "يغلق" : "Closes"}<Input type="time" aria-label={`${ar ? "يغلق" : "Closes"} ${name}`} disabled={!day.open} value={day.end} onChange={(event) => update({ ...fields, days: fields.days.map((entry, i) => i === index ? { ...entry, end: event.target.value } : entry) })} /></label></div>; })}</div></fieldset>;
  return <OfferFields value={value && typeof value === "object" ? value as OfferDraft : { productIds: [], discount: { type: "percent", value: 1 } }} onChange={onChange} products={products} locale={locale} disabled={disabled} />;
}
