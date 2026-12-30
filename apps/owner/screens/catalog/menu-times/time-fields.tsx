// Owns the fields a menu time is set with: From and To, the week days, and boxes to tick (sections, or times to stop).
// Shared by an open row of the Menu times page and the New time window.
import { useId } from "react";
import { Check } from "lucide-react";
import { cn } from "@/apps/shared/utils";
import type { Locale } from "../catalog-model";
import { clockWords, dayName, say, WEEK } from "./words";

const QUARTERS = Array.from({ length: 96 }, (_, index) => index * 15);

export const sameTimeError = (locale: Locale) => say(locale, "From and To are the same time. Change one of them.", "وقت البداية هو وقت النهاية نفسه. غيّر أحدهما.");

/** From and To, written with AM and PM (ص and م). An end at or before the start is the next day's; the same time is refused. */
export function RangeFields({ locale, from, to, error, onChange }: { locale: Locale; from: number | null; to: number | null; error?: string; onChange: (from: number | null, to: number | null) => void }) {
  const note = useId();
  const same = from !== null && from === to;
  const wrong = error || (same ? sameTimeError(locale) : "");
  const box = (label: string, value: number | null, pick: (minute: number) => void) => {
    const choices = value === null || value % 15 === 0 ? QUARTERS : [...QUARTERS, value].sort((a, b) => a - b);
    return <label className="grid min-w-0 gap-1 text-sm font-medium">
      {label}
      <select aria-invalid={wrong ? true : undefined} aria-describedby={wrong ? note : undefined} value={value ?? ""} onChange={(event) => pick(Number(event.target.value))}
        className="h-11 w-full min-w-0 appearance-none rounded-md border bg-background px-3 text-base font-normal tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive">
        {value === null && <option value="">--:--</option>}
        {choices.map((minute) => <option key={minute} value={minute}>{clockWords(minute, locale)}</option>)}
      </select>
    </label>;
  };
  return <div className="grid gap-1">
    <div className="grid grid-cols-2 gap-2">
      {box(say(locale, "From", "من"), from, (minute) => onChange(minute, to))}
      {box(say(locale, "To", "إلى"), to, (minute) => onChange(from, minute))}
    </div>
    {wrong ? <p id={note} role="alert" className="text-sm text-destructive">{wrong}</p>
      : from !== null && to !== null && to < from && to > 0 && <p className="text-sm text-muted-foreground">{say(locale, `Ends at ${clockWords(to, "en")} the next day.`, `ينتهي في ${clockWords(to, "ar")} من اليوم التالي.`)}</p>}
  </div>;
}

const chip = (on: boolean) => cn("flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-lg border px-3 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.97]",
  on ? "border-foreground bg-foreground text-background" : "hover:bg-muted");

/** The week, Saturday first. The last day picked stays: a time runs on at least one. */
export function DayChips({ locale, days, onChange }: { locale: Locale; days: readonly number[]; onChange: (days: number[]) => void }) {
  return <div role="group" aria-label={say(locale, "Days", "الأيام")} className="grid grid-cols-4 gap-2">
    {WEEK.map((day) => {
      const on = days.includes(day);
      return <button key={day} type="button" aria-pressed={on} className={cn(chip(on), "px-1")}
        onClick={() => { if (on && days.length === 1) return; onChange(on ? days.filter((one) => one !== day) : [...days, day].sort((a, b) => a - b)); }}>{dayName(day, locale)}</button>;
    })}
  </div>;
}

/** Boxes to tick, as wide as their words. */
export function TickChips({ label, items, ticked, onToggle }: { label: string; items: ReadonlyArray<{ id: string; name: string }>; ticked: readonly string[]; onToggle: (id: string) => void }) {
  return <div role="group" aria-label={label} className="flex flex-wrap gap-2">
    {items.map((item) => {
      const on = ticked.includes(item.id);
      return <button key={item.id} type="button" aria-pressed={on} data-item={item.id} onClick={() => onToggle(item.id)} className={cn(chip(on), "max-w-full")}>
        {on && <Check aria-hidden="true" className="size-4 shrink-0" />}<span className="min-w-0 break-words">{item.name}</span></button>;
    })}
  </div>;
}
