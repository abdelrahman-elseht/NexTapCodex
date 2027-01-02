// Owns the Lost, Late and Busy places of the report page, each in the same order: its answer in one sentence, its drawing, and
// its details. Sales is sales.tsx; the suggestion after them is suggestion.tsx.
import { salesCopy, type Locale } from "../order-history/sales-copy";
import { between, hourWords, reportCopy, shortDate, sums, timeWords } from "./copy";
import { HourBars } from "./hour-bars";
import { busiest, isRange, spanOf, stretches, type View } from "./numbers";
import { answer, quiet, Rows, Say } from "./press";
import { PendingLine } from "./summary";

const NEWEST = 6, WAITS = 6, HOURS = 5, STRETCHES = 2;
type Shown = { view: View; locale: Locale };
export type Timed = "lost" | "late" | "hours";

/** The area in one full sentence. */
export function answerOf(area: Timed, view: View, locale: Locale): string {
  const t = reportCopy[locale], { lost, late } = view, span = spanOf(view);
  if (area === "lost") return lost.orders ? t.lostAnswer(lost.orders, sums(lost.money, view.currency, locale), span) : t.noneLost(span);
  if (area === "late") return !view.timed ? t.notTimed : late.orders ? t.lateAnswer(late.orders, late.minutes, span) : t.noneLate(late.minutes, span);
  const at = busiest(view), shut = view.quiet ? stretches(view.hours, view.quiet.quiet) : [];
  return at === null ? t.noSales(span) : t.busyAnswer(hourWords(at, locale), shut.slice(0, STRETCHES).map(([from, to]) => between(from, to, locale)), shut.length > STRETCHES, view.quiet !== null && !shut.length, span);
}

/** In a range the day is said too. */
const when = (day: string, time: string, { view, locale }: Shown) => isRange(view.period) ? `${shortDate(day, locale)}${locale === "ar" ? "،" : ","} ${time}` : time;

export function Lost({ view, locale }: Shown) {
  const t = reportCopy[locale], { lost, currency } = view, range = isRange(view.period);
  const listed = range ? lost.list.slice(0, NEWEST) : lost.list, more = lost.orders - listed.length;
  const groups = ([["cancelled", t.cancelled], ["waiting", t.unanswered]] as const).filter(([key]) => lost[key] > 0);
  return (
    <>
      <h2 className={answer}><Say text={answerOf("lost", view, locale)} red={lost.orders} /></h2>
      {view.pending.orders > 0 && <div className="mt-4" data-report-pending><PendingLine view={view} locale={locale} /></div>}
      {(view.timed || !lost.orders) && <HourBars view={view} mark="lost" locale={locale} />}
      {listed.length > 0 ? (
        <div data-report-lost="orders">
          <Rows title={range && more > 0 ? t.lostNewest : t.lostList} after={more > 0 ? t.more(more) : undefined} rows={listed.map((order, at) => ({ key: `${order.at} ${at}`, strong: true,
            cells: [when(order.day, hourWords(order.hour, locale), { view, locale }), t[order.reason], order.total ? sums({ [order.currency ?? currency]: order.total }, currency, locale) : ""] }))} />
        </div>
      ) : lost.orders > 0 && (
        <div data-report-lost="groups">
          <Rows title={t.lostList} rows={groups.map(([key, name]) => ({ key, cells: [name, lost[key], sums(view.sum.lost[key].money, currency, locale)] }))} />
        </div>
      )}
      <Fake view={view} locale={locale} />
    </>
  );
}
/** Orders staff marked fake: counted nowhere, and said so. */
export const Fake = ({ view, locale }: Shown) => view.sum.fake > 0 ? <p className={`mt-4 ${quiet}`} data-report-fake>{salesCopy[locale].fake(view.sum.fake)}</p> : null;

export function Late({ view, locale }: Shown) {
  const t = reportCopy[locale], { late } = view, listed = late.list.slice(0, WAITS), more = late.orders - listed.length;
  return (
    <>
      <h2 className={answer}><Say text={answerOf("late", view, locale)} red={late.orders} /></h2>
      {view.timed && !late.orders && view.sum.confirmSeconds !== null && <p className="mt-2" data-report-usual>{t.usual(view.sum.confirmSeconds)}</p>}
      {view.timed && <HourBars view={view} mark="late" locale={locale} />}
      {listed.length > 0 && (
        <div data-report-waits>
          <Rows title={t.longest} after={more > 0 ? t.more(more) : undefined} rows={listed.map((order, at) => ({ key: `${order.at} ${at}`, strong: true, faint: true, cells: [t.wait(order.seconds),
            order.mode === "delivery" ? t.delivery : order.mode === "pickup" ? t.pickup : order.table ? t.table(order.table) : "",
            // the minutes past the hour are the same on every clock that is whole hours from UTC, as the café's is
            when(order.day, timeWords(order.hour, new Date(order.at).getUTCMinutes(), locale), { view, locale })] }))} />
        </div>
      )}
    </>
  );
}

export function Busy({ view, locale }: Shown) {
  const t = reportCopy[locale], counts = view.sum.byHour;
  const most = counts.map((count, hour) => ({ count, hour })).filter(({ count }) => count > 0).sort((a, b) => b.count - a.count || a.hour - b.hour).slice(0, HOURS);
  return (
    <>
      <h2 className={answer}>{answerOf("hours", view, locale)}</h2>
      <HourBars view={view} mark="busy" locale={locale} />
      {most.length > 0 && <div data-report-top-hours><Rows title={t.topHours} rows={most.map(({ count, hour }, at) => ({ key: String(hour), strong: at === 0, cells: [hourWords(hour, locale), t.orders(count)] }))} /></div>}
    </>
  );
}
