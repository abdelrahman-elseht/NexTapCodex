// Owns the opening hours editor: press the days, set one time for them (or closed), see the week change, then the
// window's one button saves them. Below the week: special dates (a day off, a holiday, different hours), one line until
// opened. The page works "Open now" or "Closed now" out from these and the café's time zone ("Page style and words",
// ../look/zone-screen.tsx) on the guest's phone (open-status.js). Mapping: hours-model.ts; several days at once: hours-days.ts.
// DayRows and TimePair are the older row-per-day controls, still used by order times and the update banner.
import { useState } from "react";
import { ChevronDown, Pencil } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { wallTime } from "@/apps/shared/clock";
import { cn } from "@/apps/shared/utils";
import type { Anchor } from "../../../help/anchors";
import { pick, type Locale } from "../copy";
import type { ProfileModel } from "../profile-model";
import { Switch } from "./controls";
import { applyDays, dayValue, daysName, rangesName, weekDays, weekGroups, writtenAnotherWay, type Day } from "./hours-days";
import { DAY_NAMES, MAX_SPECIAL_DATES, newSpecialRow, specialRowsFrom, specialRowsProblem, timeOf, timezoneOf, withSpecialRows, type DayRow, type SpecialRow } from "./hours-model";
import type { EditorProps } from "./types";

const inputClass = "h-11 text-base";
// on a 320 px phone the usual padding cuts AM/PM off
const timeClass = `${inputClass} max-[359px]:px-1`;
const QUARTERS = Array.from({ length: 96 }, (_, index) => timeOf(index * 15));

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

/** A large time box that opens the phone's own list, written with AM and PM (ص and م). */
function TimeBox({ locale, caption, label, value, onChange, pen }: { locale: Locale; caption: string; label: string; value: string; onChange: (next: string) => void; pen?: boolean }) {
  const choices = !value || QUARTERS.includes(value) ? QUARTERS : [...QUARTERS, value].sort();
  return (
    <label className="relative grid min-w-0 gap-0.5 rounded-xl border px-3 pt-2 pb-1 focus-within:ring-3 focus-within:ring-ring/50">
      {pen && <Pencil aria-hidden="true" className="pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2" />}
      <span className="text-xs text-muted-foreground">{caption}</span>
      <select aria-label={label} className="h-10 w-full appearance-none bg-transparent text-xl font-semibold tabular-nums outline-none min-[360px]:text-2xl" value={value} onChange={(event) => onChange(event.target.value)}>
        {!value && <option value="">--:--</option>}
        {choices.map((time) => <option key={time} value={time}>{wallTime(time, locale)}</option>)}
      </select>
    </label>
  );
}

export function TimeBoxes({ locale, of, start, end, onChange, pen, say }: { locale: Locale; of: string; start: string; end: string; onChange: (patch: { start?: string; end?: string }) => void; /** A pencil in each box. */ pen?: boolean; /** Said under the boxes, plainly, in place of the quiet note. */ say?: string }) {
  const note = overnightNote(locale, start, end);
  const named = (word: string) => (of ? `${of} ${word}` : word);
  return (
    <div className="grid gap-1">
      <div className="grid grid-cols-2 gap-2">
        <TimeBox locale={locale} caption={pick(locale, "Opens", "يفتح")} label={named(pick(locale, "Opens", "يفتح"))} value={start} pen={pen ?? false} onChange={(next) => onChange({ start: next })} />
        <TimeBox locale={locale} caption={pick(locale, "Closes", "يغلق")} label={named(pick(locale, "Closes", "يغلق"))} value={end} pen={pen ?? false} onChange={(next) => onChange({ end: next })} />
      </div>
      {say ? <p role="status" className="text-sm font-semibold">{say}</p> : note && <p className="text-xs text-muted-foreground">{note}</p>}
    </div>
  );
}

/** One line that opens in place: its name, what it holds now, and the arrow. */
function Line({ title, value, open, onToggle, help }: { title: string; value: string; open: boolean; onToggle: () => void; help?: string | undefined }) {
  return (
    <button type="button" data-help={help} aria-expanded={open} onClick={onToggle} className="flex min-h-12 w-full items-center justify-between gap-3 rounded-lg text-start text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
      <span className="font-medium">{title}</span>
      <span className="flex min-w-0 items-center gap-2 text-muted-foreground">
        <bdi className="truncate">{value}</bdi>
        <ChevronDown aria-hidden="true" className={cn("size-4 shrink-0 transition-transform motion-reduce:transition-none", open && "rotate-180")} />
      </span>
    </button>
  );
}

export function SpecialDates({ locale, model, timezone, onChange }: { locale: Locale; model: ProfileModel; timezone: string; onChange: (next: ProfileModel) => void }) {
  const rows = specialRowsFrom(model);
  const save = (next: SpecialRow[]) => onChange(withSpecialRows(model, next));
  const update = (index: number, patch: Partial<SpecialRow>) => save(rows.map((row, position) => (position === index ? { ...row, ...patch } : row)));
  const full = rows.length >= MAX_SPECIAL_DATES;
  return (
    <section className="grid gap-3 pb-2" aria-label={pick(locale, "Special dates", "أيام خاصة")}>
      <p className="text-xs text-muted-foreground">{pick(locale, "A day off, a holiday or different hours. These replace the usual hours on those days.", "يوم إجازة أو عطلة أو مواعيد مختلفة. تحل محل المواعيد المعتادة في تلك الأيام.")}</p>
      <ul className="grid gap-2">
        {rows.map((row, index) => {
          const label = `${pick(locale, "Special date", "يوم خاص")} ${index + 1}`;
          return (
            <li key={index} className="grid gap-2 rounded-xl bg-muted p-3">
              <div className="grid grid-cols-2 gap-2">
                <label className="grid gap-1 text-xs text-muted-foreground">
                  {pick(locale, "From", "من")}
                  <Input type="date" dir="ltr" aria-label={`${label} ${pick(locale, "from", "من")}`} className={`${inputClass} bg-background`} value={row.from} onChange={(event) => update(index, { from: event.target.value, ...(row.to < event.target.value ? { to: event.target.value } : {}) })} />
                </label>
                <label className="grid gap-1 text-xs text-muted-foreground">
                  {pick(locale, "To", "إلى")}
                  <Input type="date" dir="ltr" aria-label={`${label} ${pick(locale, "to", "إلى")}`} className={`${inputClass} bg-background`} min={row.from || undefined} value={row.to} onChange={(event) => update(index, { to: event.target.value })} />
                </label>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm">{row.open ? pick(locale, "Open, with these hours", "مفتوح بهذه المواعيد") : pick(locale, "Closed all day", "مغلق طوال اليوم")}</span>
                <Switch label={`${label} ${row.open ? pick(locale, "open", "مفتوح") : pick(locale, "closed", "مغلق")}`} checked={row.open} onCheckedChange={(open) => update(index, { open })} />
              </div>
              {row.open && <div className="rounded-xl bg-background"><TimeBoxes locale={locale} of={label} start={row.start} end={row.end} onChange={(patch) => update(index, patch)} /></div>}
              <Button type="button" variant="ghost" className="min-h-11 justify-self-start" onClick={() => save(rows.filter((_, position) => position !== index))}>
                {pick(locale, "Remove", "حذف")}
              </Button>
            </li>
          );
        })}
      </ul>
      <div data-help="tour.hours.add-day" className="flex flex-wrap gap-2">
        <Button type="button" variant="secondary" className="min-h-11" disabled={full} onClick={() => save([...rows, newSpecialRow(timezone)])}>
          {pick(locale, "Closed today", "مغلق اليوم")}
        </Button>
        <Button type="button" variant="secondary" className="min-h-11" disabled={full} onClick={() => save([...rows, { ...newSpecialRow(timezone), open: true }])}>
          {pick(locale, "Different hours today", "مواعيد مختلفة اليوم")}
        </Button>
      </div>
    </section>
  );
}

/** The week, one row per day with its switch and times: a type's own order times (order-types-form.tsx), where `of`
 *  names the type in each control's label. */
export function DayRows({ locale, dayNames, rows, onUpdate, of = "", help, dayHelp }: { locale: Locale; dayNames: string[]; rows: DayRow[]; onUpdate: (index: number, patch: Partial<DayRow>) => void; of?: string; /** Lesson marker for the week's list. */ help?: Anchor; /** Marker of its first day. */ dayHelp?: Anchor }) {
  return (
    <ul className="grid gap-2" data-help={help}>
      {rows.map((row, index) => {
        const label = of ? `${of} ${dayNames[index]}` : dayNames[index]!;
        return (
          <li key={dayNames[index]} data-help={index === 0 ? dayHelp : undefined} className={of ? "grid gap-2 border-t pt-2" : "grid gap-2 rounded-xl border p-3 sm:grid-cols-[7rem_1fr] sm:items-center"}>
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

/** What saving will do that the owner might not expect, for the picked days. */
function dayNotes(locale: Locale, days: Day[], picked: readonly number[], value: DayRow): string[] {
  const names = (rows: number[]) => rows.map((row) => DAY_NAMES[locale][row]).join(pick(locale, ", ", "، "));
  const notes: string[] = [];
  const two = picked.filter((row) => days[row]!.ranges.length > 1);
  if (two.length) notes.push(pick(locale, `${names(two)}: two opening times now. Saving replaces them with this one.`, `${names(two)}: لها موعدان الآن. الحفظ يستبدلهما بهذا الموعد.`));
  const closed = picked.filter((row) => !days[row]!.ranges.length);
  if (value.open && closed.length) notes.push(pick(locale, `Closed now: ${names(closed)}. Saving opens ${closed.length === 1 ? "it" : "them"}.`, `مغلق الآن: ${names(closed)}. الحفظ يفتحها.`));
  if (new Set(picked.map((row) => JSON.stringify(days[row]!.ranges))).size > 1) notes.push(pick(locale, "These days have different times now. They all get this one.", "لهذه الأيام مواعيد مختلفة الآن. ستأخذ كلها هذا الموعد."));
  return notes;
}

export function HoursEditor({ ctx, model, onChange, onPickedDays, startSpecial = false }: EditorProps) {
  const { locale } = ctx;
  // The hours as they were when the window opened: days that are not picked stay exactly so.
  const [base] = useState(model);
  const [picked, setPicked] = useState<number[]>([]);
  const [value, setValue] = useState<DayRow | null>(null);
  const [special, setSpecial] = useState(startSpecial);
  const before = weekDays(base);
  const now = picked.length && value ? before.map((day, row): Day => (picked.includes(row) ? { ranges: value.open ? [{ start: value.start, end: value.end }] : [] } : day)) : before;
  const timezone = timezoneOf(model);
  const rows = specialRowsFrom(model);
  const specialOpen = special || specialRowsProblem(rows, locale) !== null;

  function set(days: number[], next: DayRow | null) {
    setPicked(days);
    setValue(next);
    onChange(applyDays(model, base, days, next));
    onPickedDays?.(days.length);
  }
  const press = (row: number) => {
    const days = picked.includes(row) ? picked.filter((each) => each !== row) : [...picked, row].sort((a, b) => a - b);
    set(days, days.length ? value ?? dayValue(before, row) : null);
  };
  const every = picked.length === 7;
  const all = () => set(every ? [] : [0, 1, 2, 3, 4, 5, 6], every ? null : value ?? dayValue(before, Math.max(0, before.findIndex((day) => day.ranges.length))));
  const chip = (on: boolean) => cn("min-h-12 min-w-0 rounded-xl px-1 text-[0.8125rem] outline-none transition-transform focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-95 motion-reduce:transition-none",
    on ? "bg-foreground font-semibold text-background" : "bg-muted");
  const heading = "text-base font-semibold";

  return (
    <div data-help="editor.fields" className="grid gap-5">
      <section className="grid gap-2">
        <h3 className={heading}>{pick(locale, "Which days?", "أي أيام؟")}</h3>
        <div role="group" data-help="hours.days" aria-label={pick(locale, "Which days?", "أي أيام؟")} className="grid grid-cols-3 gap-2 min-[360px]:grid-cols-4">
          {DAY_NAMES[locale].map((name, row) => (
            <button key={name} type="button" aria-pressed={picked.includes(row)} className={chip(picked.includes(row))} onClick={() => press(row)}>{name}</button>
          ))}
          <button type="button" data-help="hours.same" aria-pressed={every} className={cn(chip(every), !every && "border bg-background")} onClick={all}>{pick(locale, "All days", "كل الأيام")}</button>
        </div>
      </section>

      <section className="grid gap-2">
        <h3 className={cn(heading, !value && "text-muted-foreground/60")}>{pick(locale, "What time?", "ما المواعيد؟")}</h3>
        {!value && <p className="text-sm text-muted-foreground">{pick(locale, "Press the days first.", "اختر الأيام أولًا.")}</p>}
        {value && (
          <>
            {value.open && <div data-help="tour.hours.times" className="grid"><TimeBoxes locale={locale} of="" start={value.start} end={value.end} onChange={(patch) => set(picked, { ...value, ...patch })} /></div>}
            <label data-help="tour.hours.closed" className="flex min-h-12 items-center justify-between gap-3 text-sm">
              <span>{pick(locale, "Closed these days", "مغلق في هذه الأيام")}</span>
              <Switch label={pick(locale, "Closed these days", "مغلق في هذه الأيام")} checked={!value.open} onCheckedChange={(closed) => set(picked, { ...value, open: !closed })} />
            </label>
            {dayNotes(locale, before, picked, value).map((note) => <p key={note} role="status" className="text-sm text-muted-foreground">{note}</p>)}
          </>
        )}
      </section>

      <section data-help="tour.hours.week" className="grid gap-1 border-t pt-3" aria-label={pick(locale, "Your week", "أسبوعك")}>
        <h3 className="text-xs text-muted-foreground">{pick(locale, "Your week", "أسبوعك")}</h3>
        {writtenAnotherWay(base) && !picked.length ? (
          <>
            <ul className="grid gap-1 text-sm">
              {base.openingHours.map((row, index) => <li key={index} className="flex justify-between gap-3"><bdi>{row.day}</bdi><bdi>{row.hours}</bdi></li>)}
            </ul>
            <p className="text-sm text-muted-foreground">{pick(locale, "Saving days here replaces these lines.", "حفظ الأيام هنا يستبدل هذه السطور.")}</p>
          </>
        ) : !picked.length && !base.openingHours.length && !base.openingWeek?.intervals?.length ? (
          <p className="text-sm text-muted-foreground">{pick(locale, "Not set yet.", "لم تُحدد بعد.")}</p>
        ) : (
          <ul className="grid gap-1.5 text-sm">
            {weekGroups(now, picked).map((group) => (
              <li key={group.from} data-picked={group.picked || undefined} className={cn("flex justify-between gap-3", group.picked && "font-semibold")}>
                <span>{daysName(group.from, group.to, locale)}</span>
                <span className="text-end">{rangesName(group.ranges, locale)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid border-t">
        <div data-help="hours.special" className="grid">
          <Line title={pick(locale, "Holiday or special day", "إجازة أو يوم خاص")} value={rows.length ? String(rows.length) : ""} open={specialOpen} {...(specialOpen ? {} : { help: "tour.hours.special" })} onToggle={() => setSpecial(!specialOpen)} />
          {specialOpen && <SpecialDates locale={locale} model={model} timezone={timezone} onChange={onChange} />}
        </div>
      </div>
    </div>
  );
}
