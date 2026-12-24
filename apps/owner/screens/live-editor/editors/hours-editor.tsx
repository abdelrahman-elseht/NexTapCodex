// Owns the opening hours editor: one row per day with an open switch and time pickers, a same-hours shortcut, the café's
// time zone, and special dates (a day off, a holiday, different hours) that replace a day's hours.
// The page works "Open now" or "Closed now" out from these on the guest's phone (open-status.js). Mapping: hours-model.ts.
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import type { Anchor } from "../../../help/anchors";
import { pick, type Locale } from "../copy";
import type { ProfileModel } from "../profile-model";
import { Switch } from "./controls";
import { DAY_NAMES, MAX_SPECIAL_DATES, newSpecialRow, rowsFrom, specialRowsFrom, timezoneOf, withRows, withSpecialRows, type DayRow, type SpecialRow } from "./hours-model";
import type { EditorProps } from "./types";

const inputClass = "h-11 text-base";
// on a 320 px phone the usual padding cuts AM/PM off
const timeClass = `${inputClass} max-[359px]:px-1`;

/** Every time zone this browser knows, with the current one first when it is not in the list. */
function timezoneChoices(current: string): string[] {
  const known = (Intl as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.("timeZone") ?? [];
  return known.includes(current) ? known : [current, ...known];
}

function overnightNote(locale: Locale, start: string, end: string): string {
  if (!start || !end) return ""; // an unset time (the setup wizard's empty hours) says nothing yet
  if (start === end) return pick(locale, "Open 24 hours", "مفتوح 24 ساعة");
  return end < start ? pick(locale, "Closes after midnight", "يغلق بعد منتصف الليل") : "";
}

export function TimePair({ locale, label, start, end, onChange }: { locale: Locale; label: string; start: string; end: string; onChange: (patch: { start?: string; end?: string }) => void }) {
  const note = overnightNote(locale, start, end);
  return (
    <div className="grid gap-1">
      <div className="grid grid-cols-2 gap-2">
        <label className="grid gap-1 text-xs text-muted-foreground">
          {pick(locale, "Opens", "يفتح")}
          <Input type="time" step={900} dir="ltr" aria-label={`${label} ${pick(locale, "opens", "يفتح")}`} className={timeClass} value={start} onChange={(event) => onChange({ start: event.target.value })} />
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">
          {pick(locale, "Closes", "يغلق")}
          <Input type="time" step={900} dir="ltr" aria-label={`${label} ${pick(locale, "closes", "يغلق")}`} className={timeClass} value={end} onChange={(event) => onChange({ end: event.target.value })} />
        </label>
      </div>
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
    </div>
  );
}

function SpecialDates({ locale, model, timezone, onChange }: { locale: Locale; model: ProfileModel; timezone: string; onChange: (next: ProfileModel) => void }) {
  const rows = specialRowsFrom(model);
  const save = (next: SpecialRow[]) => onChange(withSpecialRows(model, next));
  const update = (index: number, patch: Partial<SpecialRow>) => save(rows.map((row, position) => (position === index ? { ...row, ...patch } : row)));
  const full = rows.length >= MAX_SPECIAL_DATES;
  return (
    <section data-help="hours.special" className="grid gap-3" aria-label={pick(locale, "Special dates", "أيام خاصة")}>
      <div className="grid gap-1">
        <h3 className="text-sm font-medium">{pick(locale, "Special dates", "أيام خاصة")}</h3>
        <p className="text-xs text-muted-foreground">{pick(locale, "A day off, a holiday or different hours. These replace the usual hours on those days.", "يوم إجازة أو عطلة أو مواعيد مختلفة. تحل محل المواعيد المعتادة في تلك الأيام.")}</p>
      </div>
      <ul className="grid gap-2">
        {rows.map((row, index) => {
          const label = `${pick(locale, "Special date", "يوم خاص")} ${index + 1}`;
          return (
            <li key={index} className="grid gap-2 rounded-xl border p-3">
              <div className="grid grid-cols-2 gap-2">
                <label className="grid gap-1 text-xs text-muted-foreground">
                  {pick(locale, "From", "من")}
                  <Input type="date" dir="ltr" aria-label={`${label} ${pick(locale, "from", "من")}`} className={inputClass} value={row.from} onChange={(event) => update(index, { from: event.target.value, ...(row.to < event.target.value ? { to: event.target.value } : {}) })} />
                </label>
                <label className="grid gap-1 text-xs text-muted-foreground">
                  {pick(locale, "To", "إلى")}
                  <Input type="date" dir="ltr" aria-label={`${label} ${pick(locale, "to", "إلى")}`} className={inputClass} min={row.from || undefined} value={row.to} onChange={(event) => update(index, { to: event.target.value })} />
                </label>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm">{row.open ? pick(locale, "Open, with these hours", "مفتوح بهذه المواعيد") : pick(locale, "Closed all day", "مغلق طوال اليوم")}</span>
                <Switch label={`${label} ${row.open ? pick(locale, "open", "مفتوح") : pick(locale, "closed", "مغلق")}`} checked={row.open} onCheckedChange={(open) => update(index, { open })} />
              </div>
              {row.open && <TimePair locale={locale} label={label} start={row.start} end={row.end} onChange={(patch) => update(index, patch)} />}
              <Button type="button" variant="ghost" className="min-h-11 justify-self-start" onClick={() => save(rows.filter((_, position) => position !== index))}>
                {pick(locale, "Remove", "حذف")}
              </Button>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="min-h-11" disabled={full} onClick={() => save([...rows, newSpecialRow(timezone)])}>
          {pick(locale, "Closed today", "مغلق اليوم")}
        </Button>
        <Button type="button" variant="outline" className="min-h-11" disabled={full} onClick={() => save([...rows, { ...newSpecialRow(timezone), open: true }])}>
          {pick(locale, "Different hours today", "مواعيد مختلفة اليوم")}
        </Button>
      </div>
    </section>
  );
}

/** The week, one row per day with its switch and times. Also a type's own order times (order-times-card.tsx), where
 *  `of` names the type in each control's label. */
export function DayRows({ locale, dayNames, rows, onUpdate, of = "", help }: { locale: Locale; dayNames: string[]; rows: DayRow[]; onUpdate: (index: number, patch: Partial<DayRow>) => void; of?: string; /** Lesson marker for the week's list. */ help?: Anchor }) {
  return (
    <ul className="grid gap-2" data-help={help}>
      {rows.map((row, index) => {
        const label = of ? `${of} ${dayNames[index]}` : dayNames[index]!;
        return (
          <li key={dayNames[index]} className={of ? "grid gap-2 border-t pt-2" : "grid gap-2 rounded-xl border p-3 sm:grid-cols-[7rem_1fr] sm:items-center"}>
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-medium">{dayNames[index]}</span>
              <Switch label={`${label} ${row.open ? pick(locale, "open", "مفتوح") : pick(locale, "closed", "مغلق")}`} checked={row.open} onCheckedChange={(open) => onUpdate(index, { open })} />
            </div>
            {row.open ? (
              <TimePair locale={locale} label={label} start={row.start} end={row.end} onChange={(patch) => onUpdate(index, patch)} />
            ) : (
              <p className="text-sm text-muted-foreground">{pick(locale, "Closed", "مغلق")}</p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function HoursEditor({ ctx, model, onChange }: EditorProps) {
  const { locale } = ctx;
  const dayNames = DAY_NAMES[model.language === "ar" ? "ar" : "en"];
  const rows = rowsFrom(model);
  const timezone = timezoneOf(model);
  const update = (index: number, patch: Partial<DayRow>) => onChange(withRows(model, rows.map((row, position) => (position === index ? { ...row, ...patch } : row)), timezone));
  const sameEveryDay = () => {
    const reference = rows.find((row) => row.open) ?? { open: true, start: "09:00", end: "17:00" };
    onChange(withRows(model, rows.map(() => ({ open: true, start: reference.start, end: reference.end })), timezone));
  };
  return (
    <div data-help="editor.fields" className="grid gap-4">
      <Button type="button" variant="outline" data-help="hours.same" className="min-h-11 justify-self-start" onClick={sameEveryDay}>
        {pick(locale, "Same hours every day", "نفس المواعيد كل يوم")}
      </Button>
      <DayRows locale={locale} dayNames={dayNames} rows={rows} onUpdate={update} help="hours.days" />
      <label className="grid gap-1 text-sm font-medium">
        {pick(locale, "Time zone", "المنطقة الزمنية")}
        <select className="h-11 rounded-md border bg-background px-3 text-base font-normal" dir="ltr" value={timezone} onChange={(event) => onChange(withRows(model, rows, event.target.value))}>
          {timezoneChoices(timezone).map((zone) => <option key={zone} value={zone}>{zone.replace(/_/g, " ")}</option>)}
        </select>
        <span className="text-xs font-normal text-muted-foreground">{pick(locale, "Your page shows Open now or Closed now by this clock.", "تعرض صفحتك مفتوح الآن أو مغلق الآن حسب هذا التوقيت.")}</span>
      </label>
      <SpecialDates locale={locale} model={model} timezone={timezone} onChange={onChange} />
    </div>
  );
}
