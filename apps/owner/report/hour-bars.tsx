// Owns the report page's one drawing of a day's hours, the same in Lost, Late and Busy: a bar of orders for each hour, its lost or
// late part red with the number above it, or the busiest hour dark and the hours without orders as empty places. Press an hour
// to read it in the line above.
import { useState } from "react";
import type { Locale } from "../order-history/sales-copy";
import { between, hourMark, hourWords, reportCopy } from "./copy";
import { busiest, type View } from "./numbers";
import { mark as small, quiet, ring } from "./press";

const MARKS = 5;

export function HourBars({ view, mark, locale }: { view: View; mark: "late" | "lost" | "busy"; locale: Locale }) {
  const t = reportCopy[locale], { hours, sum } = view, [chosen, setChosen] = useState<number | null>(null);
  if (!hours.length) return null;
  const part = mark === "busy" ? null : view[mark].byHour, peak = busiest(view);
  // late orders are among the confirmed ones, lost ones are not
  const all = (at: number) => sum.byHour[at]! + (mark === "lost" ? part![at]! : 0);
  const shut = new Set(mark === "busy" ? view.quiet?.quiet.filter((at) => !all(at)) ?? [] : []), top = Math.max(1, ...hours.map(all));
  const reds = part?.some(Boolean) ?? false, most = Math.max(0, ...(part ?? sum.byHour));
  const words = (at: number) => [t.atHour(hourWords(at, locale), all(at)), part && part[at]! > 0 ? (mark === "late" ? t.lateThen : t.lostThen)(part[at]!) : ""].filter(Boolean).join(locale === "ar" ? "، " : ", ");
  const key = mark === "busy" ? (peak === null ? "" : t.black) : reds ? t.red[mark] : "", step = Math.ceil(hours.length / MARKS);
  const number = (value: number, tone: string) => <span aria-hidden="true" className={`absolute inset-x-0 bottom-full flex justify-center leading-6 font-semibold ${tone} ${most > 9 ? "text-xs" : "text-[min(1rem,4.6cqi)]"}`}>{value}</span>;
  // the empty hours in a row are one place
  const places = hours.reduce<Array<{ from: number; size: number; empty: boolean }>>((into, at) => {
    const last = into[into.length - 1];
    if (shut.has(at) && last?.empty) last.size += 1; else into.push({ from: at, size: 1, empty: shut.has(at) });
    return into;
  }, []);
  return (
    <section className="mt-7" data-report-hours={mark}>
      <p className={quiet} aria-live="polite">{chosen === null ? [t.perHour, key].filter(Boolean).join(" ") : words(chosen)}</p>
      <div role="group" aria-label={t.drawing} className="mt-3.5 grid h-34 gap-x-1.25 border-b pt-6" style={{ gridTemplateColumns: `repeat(${hours.length}, minmax(0, 1fr))` }}>
        {places.map(({ from, size, empty }) => {
          const red = part?.[from] ?? 0, dark = mark === "busy" && from === peak;
          if (empty) return (
            <div key={from} role="img" aria-label={`${between(from, (from + size) % 24, locale)}: ${t.noneThen}`} data-report-empty-hours={size} style={{ gridColumn: `span ${size}` }}
              className={`flex h-17.5 items-center justify-center self-end rounded-t-md border-[1.5px] border-b-0 border-dashed border-foreground/35 text-center leading-5 text-foreground/65 ${small}`}>{size > 1 && t.noneShort}</div>
          );
          return (
            <button key={from} type="button" aria-label={words(from)} aria-pressed={chosen === from} onClick={() => setChosen(chosen === from ? null : from)} className={`flex h-full min-w-0 items-end rounded-sm ${ring}`}>
              <span className={`relative flex w-full flex-col overflow-visible rounded-t-sm ${dark ? "bg-primary" : chosen === from ? "bg-foreground/45" : "bg-foreground/22"}`} style={{ height: `${all(from) ? Math.max(5, all(from) / top * 100) : 0}%` }}>
                {red > 0 && number(red, "text-destructive")}
                {dark && number(all(from), "")}
                {red > 0 && <span className="w-full shrink-0 rounded-t-sm bg-destructive" style={{ height: `${red / all(from) * 100}%` }} />}
              </span>
            </button>
          );
        })}
      </div>
      <div aria-hidden="true" className={`mt-1 grid h-5 gap-x-1.25 text-foreground/65 ${small}`} style={{ gridTemplateColumns: `repeat(${hours.length}, minmax(0, 1fr))` }}>
        {hours.map((at, index) => <span key={at} className={`flex min-w-0 whitespace-nowrap ${index ? "justify-center" : "justify-start"}`}>{index % step === 0 && <span>{hourMark(at, locale)}</span>}</span>)}
      </div>
    </section>
  );
}
