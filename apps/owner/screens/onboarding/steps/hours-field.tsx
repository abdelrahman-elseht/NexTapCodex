// Owns the page step's opening hours: the same hours every day, which days are open, and a day's own hours, written as the week the page works
// "Open now" out from (hours-week.ts; the live editor's own mapping). It has the status looks of every field: red for a week the AI read until
// Confirm, dashed yellow while empty. Text the AI read that is not a week is shown as a red hint. Excludes where the week is stored
// (hours-week.ts), the reading of text (hours-text.ts) and saving (use-onboarding.ts).
import { useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { DAY_NAMES } from "@/apps/owner/screens/live-editor/editors/hours-model";
import { TimePair } from "@/apps/owner/screens/live-editor/editors/hours-editor";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import type { OnboardingCopy } from "../copy";
import { LOOK } from "../field-row";
import {
  DAY_CHIP_NAMES, DEFAULT_TIMES, emptyWeek, everyDay, hasOwnHours, mainTimes, weekOf, withDayOpen, withDayTimes, withMainTimes, withWeek, type DayRow, type DayTimes,
} from "../hours-week";
import type { FieldStatus, Locale } from "../types";

type Props = {
  t: OnboardingCopy; locale: Locale; model: ProfileModel; status: FieldStatus; hint: string;
  onEdit: (change: (model: ProfileModel) => ProfileModel) => void; onConfirm: () => void;
};

/** Saturday first in Arabic (the week the page's guests start on), Monday first in English; the rows themselves are Monday first. */
const DISPLAY_ORDER: Record<Locale, number[]> = { ar: [5, 6, 0, 1, 2, 3, 4], en: [0, 1, 2, 3, 4, 5, 6] };

export function HoursField({ t, locale, model, status, hint, onEdit, onConfirm }: Props) {
  const h = t.page.hours;
  // No day is open yet: the time boxes stay empty (an unknown field never shows made-up hours); the first day switched on takes the times typed, else the usual 09:00 to 17:00.
  const [idle, setIdle] = useState<DayTimes>({ start: "", end: "" });
  const ready = (times: DayTimes): DayTimes => ({ start: times.start || DEFAULT_TIMES.start, end: times.end || DEFAULT_TIMES.end });
  const [ownOpen, setOwnOpen] = useState(false);
  const rows = weekOf(model) ?? emptyWeek(ready(idle));
  const anyOpen = rows.some((row) => row.open);
  const main = anyOpen ? mainTimes(rows) : idle;
  const names = DAY_NAMES[locale];
  const chipNames = DAY_CHIP_NAMES[locale];
  const look = LOOK[status];
  const tag = status === "ok" ? "" : t.page.tags[status];
  const showOwn = ownOpen || hasOwnHours(rows);
  const change = (edit: (current: DayRow[], times: DayTimes) => DayRow[]) =>
    onEdit((current) => { const week = weekOf(current) ?? emptyWeek(ready(idle)); return withWeek(current, edit(week, week.some((row) => row.open) ? mainTimes(week) : ready(idle))); });
  return (
    <div className="grid gap-2" data-field-status={status} data-field="hours">
      <div className="flex min-h-6 items-center justify-between gap-2">
        <span className="text-sm font-semibold">{t.page.fields.hours}</span>
        {tag && <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${look.tag}`}>{tag}</span>}
      </div>
      <div className={`grid gap-3 rounded-[10px] p-3 ${look.input}`}>
        {hint && !anyOpen && <p role="status" className="text-sm text-red-800">{h.read(hint)}</p>}
        <TimePair locale={locale} label={t.page.fields.hours} start={main.start} end={main.end}
          onChange={(patch) => (anyOpen ? change((week, times) => withMainTimes(week, times, { ...times, ...patch })) : setIdle({ ...idle, ...patch }))} />
        <div role="group" aria-label={anyOpen ? t.page.fields.hours : h.pickDays} className="grid grid-cols-4 gap-1.5">
          {DISPLAY_ORDER[locale].map((index) => (
            <button key={index} type="button" aria-pressed={rows[index]!.open} aria-label={names[index]} data-day={index}
              onClick={() => change((week, times) => withDayOpen(week, index, !week[index]!.open, times))}
              className={`min-h-11 rounded-[10px] border px-1 text-sm ${rows[index]!.open ? "border-foreground bg-foreground font-semibold text-background" : "border-border bg-background"}`}>{chipNames[index]}</button>
          ))}
          <button type="button" onClick={() => change((_, times) => everyDay(times))} className="min-h-11 rounded-[10px] border border-dashed border-border bg-background px-1 text-sm">{h.sameEveryDay}</button>
        </div>
        {!anyOpen && <p className="text-xs text-muted-foreground">{h.pickDays}</p>}
        {anyOpen && (
          <button type="button" aria-expanded={showOwn} onClick={() => setOwnOpen(!showOwn)} className="min-h-11 justify-self-start text-sm font-semibold underline-offset-4 hover:underline">{h.ownHours}</button>
        )}
        {anyOpen && showOwn && (
          <ul className="grid gap-3 border-t pt-3">
            {DISPLAY_ORDER[locale].filter((index) => rows[index]!.open).map((index) => (
              <li key={index} className="grid gap-1">
                <span className="text-sm font-medium">{names[index]}</span>
                <TimePair locale={locale} label={names[index]!} start={rows[index]!.start} end={rows[index]!.end} onChange={(patch) => change((week) => withDayTimes(week, index, patch))} />
              </li>
            ))}
          </ul>
        )}
        {status === "unsure" && <Button type="button" size="touch" className="h-12 justify-self-start px-4 text-sm font-semibold" onClick={onConfirm}>{t.confirmField}</Button>}
      </div>
    </div>
  );
}
