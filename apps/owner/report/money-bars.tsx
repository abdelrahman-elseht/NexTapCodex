// Owns the report page's drawing of the money of each day. For one day: the last 14 days with it dark, and a press opens another
// day. For a range: its days, the best one dark, and a press says a day's money.
import { useState } from "react";
import type { ReportPageAnswer } from "@/workers/phase1-foundation/src/domain/report-page";
import { addDays, moneyBars } from "../order-history/sales";
import type { Locale } from "../order-history/sales-copy";
import { cash, date, dayTitle, reportCopy } from "./copy";
import { dayList, isRange, type Period, type View } from "./numbers";
import { mark, quiet, ring } from "./press";

const DAYS = 14;
const plain = (minor: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(minor / 100);

export function MoneyBars({ answer, view, locale, onPeriod }: { answer: ReportPageAnswer; view: View; locale: Locale; onPeriod: (period: Period) => void }) {
  const t = reportCopy[locale], [chosen, setChosen] = useState<string | null>(null), { today, period } = view;
  const range = isRange(period) ? period : null, open = new Set(dayList(answer));
  // today is drawn once it has an order, or when it is the day shown
  const all = moneyBars(answer.sales, range ?? "30").bars, started = period === today || (all.find((bar) => bar.key === today)?.orders ?? 0) > 0;
  const bars = range ? all : all.filter((bar) => started || bar.key < today).slice(-DAYS);
  const top = Math.max(0, ...bars.map((bar) => bar.money));
  if (bars.length < 2 || !top) return null;
  const pressed = range ? bars.find((bar) => bar.key === chosen) : undefined;
  const dark = range ? chosen ?? bars.find((bar) => bar.money === top)!.key : period;
  const near = (day: string) => day === today ? t.today : day === addDays(today, -1) ? (locale === "ar" ? "أمس" : "Yesterday") : date(day, locale);
  const words = (key: string, money: number) => t.dayMoney(dayTitle(key, locale), cash(money, view.currency, locale));
  const high = (money: number) => Math.max(money ? 4 : 1, money / top * 100);
  // the amount is wider than its bar, so it stands above the bars beside it too
  const clear = (at: number) => { const wide = bars.length > DAYS ? 5 : 2; return Math.max(...bars.slice(Math.max(0, at - wide), at + wide + 1).map((bar) => high(bar.money))); };
  return (
    <section className="mt-7" data-report-bars={range ?? "day"}>
      <p className={quiet} aria-live="polite">{pressed ? words(pressed.key, pressed.money) : t.moneyDays(bars.length, t.unit(view.currency))}</p>
      <div role="group" aria-label={t.moneyDays(bars.length, "")} className={`mt-3.5 flex h-34 items-end border-b pt-6 ${bars.length > DAYS ? "gap-0.5" : "gap-1.25"}`}>
        {bars.map((bar, at) => {
          const on = bar.key === dark, side = at < bars.length / 3 ? "start-0" : at >= bars.length * 2 / 3 ? "end-0" : "start-1/2 ltr:-translate-x-1/2 rtl:translate-x-1/2";
          return (
            <button key={bar.key} type="button" aria-label={words(bar.key, bar.money)} aria-pressed={range ? chosen === bar.key : bar.key === period} disabled={!range && !open.has(bar.key)}
              onClick={() => range ? setChosen(chosen === bar.key ? null : bar.key) : onPeriod(bar.key)} className={`relative flex h-full min-w-0 flex-1 items-end rounded-sm ${ring}`}>
              {on && bar.money > 0 && <span aria-hidden="true" className={`absolute leading-6 font-semibold whitespace-nowrap tabular-nums ${side}`} style={{ bottom: `${clear(at)}%` }}>{plain(bar.money)}</span>}
              <span className={`w-full rounded-t-sm ${on ? "bg-primary" : "bg-foreground/22"}`} style={{ height: `${high(bar.money)}%` }} />
            </button>
          );
        })}
      </div>
      <p aria-hidden="true" className={`mt-1 flex justify-between gap-3 text-foreground/65 ${mark}`}><span>{near(bars[0]!.key)}</span><span>{near(bars[bars.length - 1]!.key)}</span></p>
    </section>
  );
}
