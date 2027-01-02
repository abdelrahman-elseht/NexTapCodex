// Owns the quiet first line of the report page: the café's name and the date control, which opens in place: one day, the last 7
// or 30 days, and the day before and after. Excludes what the days hold (numbers.ts).
import { useRef, useState } from "react";
import { addDays } from "../order-history/sales";
import type { Locale } from "../order-history/sales-copy";
import { date, dayLine, dayTitle, reportCopy } from "./copy";
import { isRange, type Period } from "./numbers";
import { Arrow, quiet, ring } from "./press";

const option = `flex min-h-13 w-full items-center justify-between gap-3 text-start ${ring}`;

export function Top({ name, period, days, today, locale, onPeriod }: { name: string; period: Period | null; days: readonly string[]; today: string; locale: Locale; onPeriod: (period: Period) => void }) {
  const t = reportCopy[locale], [open, setOpen] = useState(false), control = useRef<HTMLButtonElement>(null);
  const close = () => { setOpen(false); control.current?.focus({ preventScroll: true }); };
  const pick = (next: Period) => { onPeriod(next); close(); };
  const range = period !== null && isRange(period), at = period === null ? -1 : days.indexOf(period);
  // back from a range to the day the report is about
  const day = days[at] ?? days[days.length - 2]!;
  const options: Array<[to: Period, name: string, days: string]> = [[day, t.oneDay, dayLine(day, today, locale)],
    ["7", t.last["7"], t.toToday(date(addDays(today, -6), locale))], ["30", t.last["30"], t.toToday(date(addDays(today, -29), locale))]];
  const step = (to: string | undefined, back: boolean) => (
    <button type="button" disabled={!to} aria-label={`${back ? t.before : t.after}${to ? `: ${dayTitle(to, locale)}` : ""}`} onClick={() => to && onPeriod(to)} className={`flex min-h-13 items-center gap-2 disabled:opacity-35 ${ring}`}>
      {back && <Arrow to="back" />}{back ? t.before : t.after}{!back && <Arrow to="on" />}
    </button>
  );
  return (
    <header>
      <div className="flex min-h-14 items-center justify-between gap-3 @max-3xs:flex-col @max-3xs:items-start @max-3xs:gap-0">
        <h1 className="min-w-0 truncate text-foreground/65 @max-3xs:whitespace-normal" dir="auto">{name}</h1>
        {period !== null && (
          <button ref={control} type="button" aria-expanded={open} aria-controls="report-days" onClick={() => setOpen(!open)} onKeyDown={(event) => { if (event.key === "Escape") setOpen(false); }} className={`flex min-h-11 shrink-0 items-center gap-1.5 text-start @max-3xs:shrink ${ring}`}>
            <span aria-live="polite" data-report-days>{range ? t.last[period] : dayLine(period, today, locale)}</span><Arrow to={open ? "up" : "down"} />
          </button>
        )}
      </div>
      {open && period !== null && (
        <div id="report-days" role="group" aria-label={t.which} className="mb-3 rounded-2xl bg-muted px-4 py-1.5" onKeyDown={(event) => { if (event.key === "Escape") close(); }}>
          {options.map(([to, label, covers]) => {
            const on = to === period;
            return (
              <button key={label} type="button" aria-pressed={on} onClick={() => pick(to)} className={option}>
                <span><span className={`block ${on ? "font-semibold" : ""}`}>{label}</span><span className={`block ${quiet}`}>{covers}</span></span>
                {on && <svg viewBox="0 0 20 20" aria-hidden="true" className="size-5 shrink-0 fill-none stroke-current stroke-2"><path d="m4 10.5 4 4 8-9" strokeLinecap="round" strokeLinejoin="round" /></svg>}
              </button>
            );
          })}
          {!range && <div className="mt-1 flex flex-wrap justify-between gap-x-4 border-t">{step(days[at - 1], true)}{step(days[at + 1], false)}</div>}
        </div>
      )}
    </header>
  );
}
