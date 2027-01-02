// Owns the report page's one drawing of a day's hours, the same in every section: a bar of orders for each hour, its late or lost
// part in red with the number above it, and a pale column where no order came. Press an hour to read it.
import { useState } from "react";
import { hour as hourName, type Locale } from "../order-history/sales-copy";
import { reportCopy } from "./copy";
import type { View } from "./numbers";
import { mark as small } from "./press";

type Mark = "late" | "lost" | "quiet";

export function HourBars({ view, mark, locale }: { view: View; mark: Mark; locale: Locale }) {
  const t = reportCopy[locale], { hours, sum } = view;
  const [chosen, setChosen] = useState<number | null>(null);
  const part = mark === "quiet" ? null : view[mark].byHour;
  // late orders are among the confirmed ones, lost ones are not
  const all = (at: number) => sum.byHour[at]! + (mark === "lost" ? part![at]! : 0);
  const shut = new Set(mark === "quiet" ? view.quiet?.quiet ?? [] : []);
  const top = Math.max(1, ...hours.map(all));
  const counts = part ?? sum.byHour, peak = counts.indexOf(Math.max(...counts)), shown = chosen ?? peak;
  const words = (at: number) => [t.atHour(hourName(at, locale), all(at)), part && part[at]! > 0 ? (mark === "late" ? t.lateThen : t.lostThen)(part[at]!) : ""].filter(Boolean).join(locale === "ar" ? "، " : ", ");
  const step = Math.max(1, Math.ceil(hours.length / 6));
  const keys: Array<[shade: string, name: string]> = mark === "quiet" ? (shut.size ? [["bg-foreground/25", t.keyOrders], ["bg-muted", t.keyQuiet]] : [])
    : [["bg-foreground/25", t.keyOrders], ["bg-destructive", mark === "late" ? t.keyLate : t.keyLost]];
  if (!hours.length) return null;
  return (
    <div data-report-hours={mark}>
      <div role="group" aria-label={t.drawing} className="flex h-28 gap-1">
        {hours.map((at) => {
          const red = part?.[at] ?? 0, height = `${all(at) ? Math.max(5, all(at) / top * 100) : 0}%`;
          return (
            <button key={at} type="button" aria-label={words(at)} aria-pressed={chosen === at} onClick={() => setChosen(chosen === at ? null : at)}
              className={`flex h-full min-w-0 flex-1 flex-col justify-end rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring ${shut.has(at) ? "bg-muted" : ""}`}>
              {/* the number stands on its own bar; the room kept above is for the highest one */}
              <span className={`flex min-h-0 flex-1 items-end ${part ? "mt-4" : ""}`}>
                <span className={`relative flex w-full flex-col rounded-t-sm ${shown === at ? "bg-foreground/50" : "bg-foreground/25"} ${!part && at === peak && chosen === null ? "bg-foreground!" : ""} ${chosen === at ? "bg-foreground/70!" : ""}`} style={{ height }}>
                  {red > 0 && <span aria-hidden="true" className={`absolute inset-x-0 bottom-full text-center leading-4 font-semibold text-destructive ${small}`}>{red}</span>}
                  {red > 0 && <span className="w-full shrink-0 rounded-t-sm bg-destructive" style={{ height: `${red / all(at) * 100}%` }} />}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      <div className={`mt-1 flex h-4 gap-1 text-muted-foreground ${small}`} aria-hidden="true">
        {hours.map((at, index) => <span key={at} className={`flex min-w-0 flex-1 whitespace-nowrap ${index ? "justify-center" : "justify-start"}`}>{index % step === 0 && <span>{hourName(at, locale)}</span>}</span>)}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
        <p aria-live="polite" className="font-medium">{words(shown)}</p>
        {keys.length > 0 && (
          <p className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
            {keys.map(([shade, name]) => <span key={name} className="flex items-center gap-1"><span aria-hidden="true" className={`size-2.5 rounded-xs ${shade}`} />{name}</span>)}
          </p>
        )}
      </div>
    </div>
  );
}
