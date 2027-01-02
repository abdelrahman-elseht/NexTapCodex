// Owns the top of the report page: the café, which days, and the money of those days with its change.
import { Chip, moneyTone } from "../order-history/change";
import { change, moneySum, weekdayOf } from "../order-history/sales";
import { Compared } from "../order-history/sales-compared";
import { salesCopy, type Locale } from "../order-history/sales-copy";
import { cash, dayTitle, digits, rangeTitle, reportCopy, sums } from "./copy";
import { isRange, type Period, type View } from "./numbers";
import { Arrow, Press, whole } from "./press";

/** Very large text: no wider than the phone, and the currency may go on a line of its own. */
const headline = "text-4xl font-semibold tracking-tight @max-3xs:text-[min(2.25rem,15cqi)]";

export function CafeLine({ name, locale, onLocale }: { name: string; locale: Locale; onLocale: () => void }) {
  const t = reportCopy[locale];
  return (
    <header className="flex items-center justify-between gap-3">
      <h1 className={`min-w-0 text-sm text-muted-foreground ${whole}`} dir="auto">{name}</h1>
      <button type="button" lang={locale === "ar" ? "en" : "ar"} aria-label={t.otherName} onClick={onLocale} className="min-h-11 shrink-0 text-sm font-medium">{t.other}</button>
    </header>
  );
}

export function Days({ period, days, today, locale, onPeriod }: { period: Period; days: readonly string[]; today: string; locale: Locale; onPeriod: (period: Period) => void }) {
  const t = reportCopy[locale], range = isRange(period), at = days.indexOf(period);
  // back from a range to the day the report is about
  const last = days[at] ?? days[days.length - 2]!;
  return (
    <>
      <div role="group" aria-label={t.which} className="grid grid-cols-3 gap-2">
        <Press className="@max-3xs:px-1" strong={!range} aria-pressed={!range} onClick={() => onPeriod(last)}>{t.day}</Press>
        <Press className="@max-3xs:px-1" strong={period === "7"} aria-pressed={period === "7"} onClick={() => onPeriod("7")}>{t.days7}</Press>
        <Press className="@max-3xs:px-1" strong={period === "30"} aria-pressed={period === "30"} onClick={() => onPeriod("30")}>{t.days30}</Press>
      </div>
      <div className="mt-1 flex min-h-11 items-center justify-between">
        {!range && <button type="button" aria-label={t.before} disabled={at <= 0} onClick={() => onPeriod(days[at - 1]!)} className="-ms-3 grid size-11 place-items-center disabled:opacity-25"><Arrow back /></button>}
        <h2 className="flex-1 text-center text-base font-semibold" aria-live="polite">{range ? rangeTitle(period, today, locale) : dayTitle(period, today, locale)}</h2>
        {!range && <button type="button" aria-label={t.after} disabled={at >= days.length - 1} onClick={() => onPeriod(days[at + 1]!)} className="-me-3 grid size-11 place-items-center disabled:opacity-25"><Arrow /></button>}
      </div>
    </>
  );
}

export function MoneyTop({ view, locale }: { view: View; locale: Locale }) {
  const t = reportCopy[locale], { sum, currency } = view;
  // orders with no price on record: their number is the headline, and no money is made up
  if (sum.orders > 0 && !sum.priced) return (
    <div className="mt-1">
      <p className={headline}>{t.orders(sum.orders)}</p>
      <p className="mt-1 text-sm text-muted-foreground">{t.noPrices}</p>
    </div>
  );
  const each = sum.priced ? sums(Object.fromEntries(Object.entries(sum.money).map(([code, minor]) => [code, Math.round(minor / sum.priced / 100) * 100])), currency, locale) : "";
  return (
    <div className="mt-1">
      <p className={`${headline} tabular-nums`}><bdi>{sums(sum.money, currency, locale).replaceAll("\u00a0", " ")}</bdi></p>
      <p className="mt-1 text-sm text-muted-foreground">{[salesCopy[locale].confirmed(sum.orders), each ? salesCopy[locale].average(each, sum.unpriced > 0) : ""].filter(Boolean).join(" · ")}</p>
      {sum.unpriced > 0 && <p className="text-sm text-muted-foreground">{salesCopy[locale].unpriced(sum.unpriced)}</p>}
      {isRange(view.period) ? view.before && <Compared sum={sum} before={view.before} range={view.period} currency={currency} locale={locale} digits={digits} /> : <WeekChange view={view} locale={locale} />}
    </div>
  );
}

/** Against the same weekday a week before, both up to the same hour when the day is not over. */
function WeekChange({ view: { week, period }, locale }: { view: View; locale: Locale }) {
  const t = reportCopy[locale];
  const percent = week && change(week.now.money, week.was.money);
  if (!week || percent === null) return null;
  const tone = moneyTone(percent), code = Object.keys(week.was.money)[0]!, day = weekdayOf(period);
  return (
    <p className="mt-2 flex flex-wrap items-center gap-2 text-sm" data-report-week>
      {tone === "same" ? <Chip tone="same">{t.same(day)}</Chip> : (
        <>
          <Chip tone={tone} up={percent > 0}><bdi>{cash(moneySum(week.now.money) - moneySum(week.was.money), code, locale, true)}</bdi> · <bdi>{Math.abs(percent)}%</bdi></Chip>
          <span className="text-muted-foreground">{t.change(percent > 0, day, week.hour !== null)}</span>
        </>
      )}
    </p>
  );
}
