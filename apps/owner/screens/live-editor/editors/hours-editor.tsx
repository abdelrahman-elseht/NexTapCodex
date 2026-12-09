// Owns the opening hours editor: one row per day with an open switch and time pickers, plus a same-hours shortcut.
// Days and times are written to the model in the profile's own format ("HH:MM–HH:MM" or the closed label).
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { pick, type Locale } from "../copy";
import type { ProfileHours, ProfileModel } from "../profile-model";
import { Switch } from "./controls";
import type { EditorProps } from "./types";

const DAY_NAMES: Record<Locale, string[]> = {
  en: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
  ar: ["الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت", "الأحد"],
};
const CLOSED: Record<Locale, string> = { en: "Closed", ar: "مغلق" };
const HOURS_PATTERN = /^(\d{2}:\d{2})–(\d{2}:\d{2})$/;
const DEFAULT_START = "09:00";
const DEFAULT_END = "17:00";

type DayRow = { open: boolean; start: string; end: string };

function isClosedText(hours: string): boolean {
  return hours.trim() === CLOSED.en || hours.trim() === CLOSED.ar;
}

function rowsFrom(model: ProfileModel): DayRow[] {
  const locale: Locale = model.language === "ar" ? "ar" : "en";
  const names = DAY_NAMES[locale];
  const hasAny = model.openingHours.length > 0;
  return names.map((name) => {
    const entry = model.openingHours.find((row) => row.day.trim().toLowerCase() === name.toLowerCase());
    if (!entry) return { open: !hasAny, start: DEFAULT_START, end: DEFAULT_END };
    const match = HOURS_PATTERN.exec(entry.hours.trim());
    if (!match) return { open: !isClosedText(entry.hours), start: DEFAULT_START, end: DEFAULT_END };
    return { open: true, start: match[1]!, end: match[2]! };
  });
}

function withRows(model: ProfileModel, rows: DayRow[]): ProfileModel {
  const locale: Locale = model.language === "ar" ? "ar" : "en";
  const openingHours: ProfileHours[] = DAY_NAMES[locale].map((day, index) => {
    const row = rows[index]!;
    return { day, hours: row.open ? `${row.start}–${row.end}` : CLOSED[locale] };
  });
  return { ...model, openingHours };
}

export function HoursEditor({ ctx, model, onChange }: EditorProps) {
  const { locale } = ctx;
  const dayNames = DAY_NAMES[model.language === "ar" ? "ar" : "en"];
  const rows = rowsFrom(model);
  const update = (index: number, patch: Partial<DayRow>) => onChange(withRows(model, rows.map((row, position) => (position === index ? { ...row, ...patch } : row))));
  const sameEveryDay = () => {
    const reference = rows.find((row) => row.open) ?? { open: true, start: DEFAULT_START, end: DEFAULT_END };
    onChange(withRows(model, rows.map(() => ({ open: true, start: reference.start, end: reference.end }))));
  };
  return (
    <div className="grid gap-4">
      <Button type="button" variant="outline" className="min-h-11 justify-self-start" onClick={sameEveryDay}>
        {pick(locale, "Same hours every day", "نفس المواعيد كل يوم")}
      </Button>
      <ul className="grid gap-2">
        {rows.map((row, index) => (
          <li key={dayNames[index]} className="grid gap-2 rounded-xl border p-3 sm:grid-cols-[7rem_1fr] sm:items-center">
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-medium">{dayNames[index]}</span>
              <Switch label={`${dayNames[index]} ${row.open ? pick(locale, "open", "مفتوح") : pick(locale, "closed", "مغلق")}`} checked={row.open} onCheckedChange={(open) => update(index, { open })} />
            </div>
            {row.open ? (
              <div className="grid grid-cols-2 gap-2">
                <label className="grid gap-1 text-xs text-muted-foreground">
                  {pick(locale, "Opens", "يفتح")}
                  <Input type="time" step={900} dir="ltr" className="h-11 text-base" value={row.start} onChange={(event) => update(index, { start: event.target.value })} />
                </label>
                <label className="grid gap-1 text-xs text-muted-foreground">
                  {pick(locale, "Closes", "يغلق")}
                  <Input type="time" step={900} dir="ltr" className="h-11 text-base" value={row.end} onChange={(event) => update(index, { end: event.target.value })} />
                </label>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">{CLOSED[model.language === "ar" ? "ar" : "en"]}</p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
