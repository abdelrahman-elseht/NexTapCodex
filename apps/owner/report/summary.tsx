// Owns the first place of the report page: the money of the days and how it changed, orders waiting for an answer now, one row
// for each area that opens it, and what the coming day holds. It suggests nothing.
import type { ReactNode } from "react";
import type { ReportPageAnswer } from "@/workers/phase1-foundation/src/domain/report-page";
import { moneyTone, TONE_TEXT } from "../order-history/change";
import { change, moneySum, weekdayOf } from "../order-history/sales";
import { dayNames, salesCopy, type Locale } from "../order-history/sales-copy";
import { moneySumParts } from "../order-history/sales-money";
import { between, cash, hourWords, reportCopy, sums } from "./copy";
import { customersCopy } from "./customers-copy";
import { ordersPath } from "./ideas";
import { busiest, isRange, spanOf, stretches, together, type View } from "./numbers";
import type { Place } from "./places";
import { Arrow, heading, Press, quiet, ring, Say } from "./press";
import { openOwnerApp } from "./telegram";

type Shown = { view: View; locale: Locale };

export function Summary({ answer, view, locale, onPlace, onLocale }: Shown & { answer: ReportPageAnswer; onPlace: (place: Place) => void; onLocale: () => void }) {
  return (
    <>
      <Headline view={view} locale={locale} />
      <Pending answer={answer} view={view} locale={locale} />
      <Areas view={view} locale={locale} onPlace={onPlace} />
      <Coming view={view} locale={locale} />
      <Language locale={locale} onLocale={onLocale} />
    </>
  );
}

/** As large as it can be on one line, whatever its length: an amount and its currency are never split. */
const Big = ({ children }: { children: string }) => (
  <bdi className="block leading-tight font-semibold tracking-tight whitespace-nowrap tabular-nums" style={{ fontSize: `min(3.75rem, ${Math.floor(170 / children.replace(/[\u200e\u200f]/g, "").length)}cqi)` }}>{children}</bdi>
);

function Headline({ view, locale }: Shown) {
  const t = reportCopy[locale], { sum, currency, period } = view, span = spanOf(view), day = isRange(period) ? "" : dayNames[locale].long[weekdayOf(period)]!;
  // orders with no price on record: their number is the headline, and no money is made up
  const counted = sum.orders > 0 && !sum.priced, parts = moneySumParts(sum.money);
  return (
    <section className="mt-7" data-report-money>
      <h2 className={heading}>{(counted ? t.ordersOf : t.salesOf)(span, day)}</h2>
      {counted ? <Big>{t.orders(sum.orders)}</Big> : parts.length ? parts.map(([code, minor]) => <Big key={code}>{cash(minor, code, locale)}</Big>) : <Big>{cash(0, currency, locale)}</Big>}
      {counted ? <p className="mt-2.5 text-foreground/65">{t.noPrices(isRange(period))}</p> : <Changed view={view} locale={locale} />}
      {!counted && sum.unpriced > 0 && <p className={`mt-1 ${quiet}`}>{salesCopy[locale].unpriced(sum.unpriced)}</p>}
    </section>
  );
}

/** Against the same weekday a week before (up to the same hour when the day is not over), or the range before. */
function Changed({ view: { sum, week, before, period }, locale }: Shown) {
  const t = reportCopy[locale], now = week?.now.money ?? sum.money, was = week?.was.money ?? before?.money ?? null, percent = change(now, was);
  if (!was || percent === null) return null;
  const than = isRange(period) ? t.than[period] : t.than.day(weekdayOf(period)), by = moneySum(now) - moneySum(was), tone = moneyTone(percent);
  return (
    <p data-report-change={tone} className={`mt-2.5 ${tone === "good" ? TONE_TEXT.good : tone === "same" ? "text-foreground/65" : ""}`}>
      {tone === "same" ? t.same(than) : t.change(by > 0, cash(Math.abs(by), Object.keys(was)[0]!, locale), than, week?.hour != null)}
    </p>
  );
}

/** Orders nobody has answered yet: they need it now, so they come before the rows. */
function Pending({ answer, view, locale }: Shown & { answer: ReportPageAnswer }) {
  if (!view.pending.orders) return null;
  return (
    <section data-report-pending className="mt-7 rounded-[1.25rem] bg-muted p-5 @max-3xs:p-4">
      <PendingLine view={view} locale={locale} />
      <Press className="mt-4" onClick={() => openOwnerApp(ordersPath(answer))}>{reportCopy[locale].pendingSee}</Press>
    </section>
  );
}
export const PendingLine = ({ view: { pending, currency }, locale }: Shown) =>
  <p className={`${heading} text-balance`}><Say text={reportCopy[locale].pending(pending.orders, sums(pending.money, currency, locale))} red={pending.orders} /></p>;

type Row = { to: Place; name: string; value: ReactNode; bad?: boolean; none?: boolean; note: string };
/** Who came back, always out of how many left a number. */
function customersRow({ sum, customers }: View, locale: Locale): Row {
  const t = reportCopy[locale], c = customersCopy[locale], count = customers?.count, row = { to: "customers" as const, name: c.row };
  if (!sum.orders) return { ...row, value: t.none, none: true, note: "" };
  if (!count) return { ...row, value: t.unknown, none: true, note: c.notKept };
  return count.left ? { ...row, value: c.cameBack(count.back), none: !count.back, note: c.ofLeft(count.left) } : { ...row, value: t.none, none: true, note: c.nobodyRow };
}

function Areas({ view, locale, onPlace }: Shown & { onPlace: (place: Place) => void }) {
  const t = reportCopy[locale], { sum, lost, late, currency } = view, at = busiest(view), near = together(lost.byHour);
  const spread = view.quiet ? stretches(view.hours, view.quiet.quiet) : null, length = ([from, to]: [number, number]) => (to - from + 24) % 24 || 24;
  const longest = spread?.length ? [...spread].sort((a, b) => length(b) - length(a))[0]! : null;
  const when = longest && between(...longest, locale);
  const lostWhen = near && { all: near.all, at: lost.orders === 1 ? t.at(hourWords(near.from, locale)) : between(near.from, near.to, locale) };
  const rows: Row[] = [
    { to: "sales", name: t.sales, value: sum.orders ? t.orders(sum.orders) : t.none, none: !sum.orders, note: !sum.orders ? "" : view.best[0] ? t.bestIs(view.best[0].name) : t.noItems(isRange(view.period)) },
    { to: "lost", name: t.lostRow, value: lost.orders || t.none, bad: lost.orders > 0, none: !lost.orders, note: lost.orders ? t.worthWhen(lost.orders, sums(lost.money, currency, locale), lostWhen) : "" },
    { to: "late", name: t.lateRow, value: !view.timed ? t.unknown : late.orders || t.none, bad: late.orders > 0, none: !late.orders, note: !view.timed ? t.notTimed : late.orders ? t.waited(late.orders, late.minutes) : "" },
    { to: "hours", name: t.busyRow, value: at === null ? t.none : hourWords(at, locale), none: at === null, note: at === null || !spread ? "" : when ? (spread.length > 1 ? t.longestQuiet : t.noOrders)(when) : t.everyHour },
    ...(view.customers ? [customersRow(view, locale)] : []),
  ];
  return (
    <div className="mt-6 border-b">
      {rows.map(({ to, name, value, bad, none, note }) => (
        <button key={to} type="button" data-report-row={to} onClick={() => onPlace(to)}
          className={`grid min-h-16 w-full grid-cols-[minmax(0,1fr)_auto_1.25rem] items-center gap-x-2.5 border-t py-2.75 text-start text-lg @max-3xs:grid-cols-[minmax(0,1fr)_1.25rem] ${ring}`}>
          <span className="font-semibold">{name}</span>
          <span className={`whitespace-nowrap tabular-nums @max-3xs:col-start-1 @max-3xs:whitespace-normal ${bad ? "text-[1.375rem] leading-7 font-semibold text-destructive" : none ? "text-foreground/65" : ""}`}>{value}</span>
          <span className="col-start-3 row-span-2 row-start-1 @max-3xs:col-start-2 @max-3xs:row-span-3"><Arrow to="on" /></span>
          {note && <span className="col-span-2 text-[0.9375rem] leading-normal text-foreground/65 @max-3xs:col-span-1 @max-3xs:col-start-1">{note}</span>}
        </button>
      ))}
    </div>
  );
}

/** What the coming day holds: booked orders, and what ends with it. */
export function Coming({ view: { next, today }, locale }: Shown) {
  const t = reportCopy[locale];
  if (!next) return null;
  const isToday = next.day === today;
  return (
    <section data-report-next className="mt-7">
      <h3 className={heading}>{isToday ? t.today : t.tomorrow}</h3>
      {next.booked && <p className="mt-1.5">{t.booked(next.booked.orders, hourWords(next.booked.first, locale))}</p>}
      {next.ending.map((each) => <p key={each.en} className="mt-1.5">{t.ending(each[locale], isToday)}</p>)}
    </section>
  );
}

export const Language = ({ locale, onLocale }: { locale: Locale; onLocale: () => void }) => (
  <p className="mt-3.5 -mb-5.5 text-center"><button type="button" lang={locale === "ar" ? "en" : "ar"} aria-label={reportCopy[locale].otherName} onClick={onLocale} className={`min-h-11 px-4 text-foreground/65 ${ring}`}>{reportCopy[locale].other}</button></p>
);
