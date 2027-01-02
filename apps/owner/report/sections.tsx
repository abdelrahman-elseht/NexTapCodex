// Owns the four topics of the report page: each one's answer in a few plain words, its number, and what it opens (its drawing,
// then its short list). Both looks use them, so they cannot say different things. The advice is advice.tsx.
import { useState, type ReactNode } from "react";
import { wallTime } from "@/apps/shared/clock";
import { TONE_TEXT } from "../order-history/change";
import { Bars } from "../order-history/sales-charts";
import { moneyBars, type SalesData } from "../order-history/sales";
import { dayNames, hour, salesCopy, type Locale } from "../order-history/sales-copy";
import type { Section } from "./advice";
import { cash, date, dayTitle, reportCopy, sums } from "./copy";
import { HourBars } from "./hour-bars";
import { dayList, isRange, peakOf, stretches, type Period, type View } from "./numbers";
import type { ReportPageAnswer } from "@/workers/phase1-foundation/src/domain/report-page";

export const SECTIONS: readonly Section[] = ["sales", "lost", "late", "hours"];
const BEST = 4, WAITS = 3, NAMES = 3, STRETCHES = 2;

/** `value`: the number. `under`: what it is about. `good`: nothing went wrong, said in one line and with nothing to open. */
export type Said = { name: string; value: ReactNode; valueUnder?: string; under: string; good: boolean; bad: boolean };

export function say(section: Section, view: View, locale: Locale): Said {
  const t = reportCopy[locale], { lost, late, sum } = view;
  const when = (byHour: readonly number[], all: number) => { const peak = peakOf(byHour); return peak ? t.peak(peak, peak.orders, all) : byHour.some(Boolean) ? t.spread : ""; };
  const dot = locale === "ar" ? "، " : ", ";
  if (section === "sales") return { name: t.sales, value: t.orders(sum.orders), under: view.best[0] ? t.sold(view.best[0].name) : sum.orders ? t.noItems : t.nothing, good: false, bad: false };
  if (section === "lost") return lost.orders
    ? { name: t.lost, value: t.orders(lost.orders), under: when(lost.byHour, lost.orders) || t.notTimed, good: false, bad: true, ...(Object.keys(lost.money).length ? { valueUnder: sums(lost.money, view.currency, locale) } : {}) }
    : { name: t.lost, value: null, under: t.noneLost, good: true, bad: false };
  if (section === "late") {
    if (!view.timed) return { name: t.late, value: null, under: t.notTimed, good: false, bad: false };
    return late.orders
      ? { name: t.late, value: t.orders(late.orders), under: when(late.byHour, late.orders), good: false, bad: true, ...(late.list[0] ? { valueUnder: t.longestWait(late.list[0].seconds) } : {}) }
      : { name: t.late, value: null, under: t.noneLate(late.minutes), good: true, bad: false };
  }
  const quiet = view.quiet ? stretches(view.hours, view.quiet.quiet) : [];
  const busiest = sum.orders ? hour(sum.byHour.indexOf(Math.max(...sum.byHour)), locale) : null;
  return { name: t.hours, value: busiest, good: false, bad: false, ...(busiest ? { valueUnder: t.busiestShort } : {}),
    under: quiet.length ? t.quiet(quiet.slice(0, STRETCHES).map(([from, to]) => t.stretch(hour(from, locale), hour(to, locale))).join(dot), Math.max(0, quiet.length - STRETCHES)) : view.quiet ? t.noQuiet : "" };
}

/** The topic in one full sentence, for a look that does not show its row. */
export function sentence(section: Section, view: View, locale: Locale): string {
  const t = reportCopy[locale], said = say(section, view, locale);
  if (section === "lost" && view.lost.orders) return t.lostAnswer(view.lost.orders, said.valueUnder ?? "");
  if (section === "late" && view.timed && view.late.orders) return t.lateAnswer(view.late.orders, view.late.minutes);
  // the sales drawing is money by day, and what sold most is the list under it
  return section === "sales" ? salesCopy[locale].moneyBy.day : said.under;
}

const heading = "mt-4 mb-1 text-sm font-semibold";

type Shown = { answer: ReportPageAnswer; view: View; locale: Locale; onPeriod: (period: Period) => void };

export function SectionBody({ section, ...shown }: Shown & { section: Section }) {
  const { view, locale } = shown, t = reportCopy[locale];
  if (section === "sales") return <SalesBody {...shown} />;
  if (section === "hours") return <HourBars view={view} mark="quiet" locale={locale} />;
  if (section === "lost") return !view.lost.orders ? null : (
    <>
      {view.lost.byHour.some(Boolean) && <HourBars view={view} mark="lost" locale={locale} />}
      <ul className="mt-3 text-sm">
        {([["cancelled", t.cancelled], ["waiting", t.waiting]] as const).filter(([key]) => view.lost[key] > 0).map(([key, name]) => {
          const worth = Object.fromEntries(Object.entries(view.sum.lost[key].money).filter(([, minor]) => minor > 0));
          return <Row key={key} first={String(view.lost[key])} name={name} value={Object.keys(worth).length ? sums(worth, view.currency, locale) : ""} />;
        })}
      </ul>
    </>
  );
  return !view.timed || !view.late.orders ? null : (
    <>
      <HourBars view={view} mark="late" locale={locale} />
      <h3 className={heading}>{t.longest}</h3>
      <ul className="text-sm">
        {view.late.list.slice(0, WAITS).map((order) => {
          // the minutes past the hour are the same on every clock that is whole hours from UTC, as the café's is
          const at = wallTime(`${String(order.hour).padStart(2, "0")}:${String(new Date(order.at).getUTCMinutes()).padStart(2, "0")}`, locale);
          const place = order.mode === "delivery" ? t.delivery : order.mode === "pickup" ? t.pickup : order.table ? t.table(order.table) : "";
          return <Row key={`${order.at} ${order.table}`} first={t.wait(order.seconds)} wide name={place} value={[isRange(view.period) ? date(order.day, locale) : "", at].filter(Boolean).join(locale === "ar" ? "، " : ", ")} quiet />;
        })}
      </ul>
    </>
  );
}

/** One line of a short list: a count, what it counts, and a value at the end. */
function Row({ first, name, value, wide = false, quiet = false }: { first: string; name: string; value: string; wide?: boolean; quiet?: boolean }) {
  return (
    <li className="flex items-baseline gap-2 py-1">
      <span className={`shrink-0 font-semibold tabular-nums ${wide ? "w-14" : "w-7"}`}>{first}</span>
      <span className="min-w-0 flex-1 truncate"><bdi>{name}</bdi></span>
      <span className={`shrink-0 tabular-nums ${quiet ? "text-muted-foreground" : ""}`}><bdi>{value}</bdi></span>
    </li>
  );
}

function SalesBody({ answer, view, locale, onPeriod }: Shown) {
  const t = reportCopy[locale], names = view.unsold.slice(0, NAMES).join(locale === "ar" ? "، " : ", ");
  return (
    <>
      <MoneyBars answer={answer} view={view} locale={locale} onPeriod={onPeriod} />
      {view.best.length > 0 && (
        <>
          <h3 className={heading}>{t.best}</h3>
          <ul className="text-sm">{view.best.slice(0, BEST).map((item) => <Row key={item.key} first={String(item.quantity)} name={item.name} value={cash(item.minor, view.currency, locale)} />)}</ul>
          <p className="mt-1 text-xs text-muted-foreground">{salesCopy[locale].itemMoney}</p>
        </>
      )}
      {names && <p className="mt-3 text-sm" data-report-unsold>{t.unsold(names, Math.max(0, view.unsold.length - NAMES))}</p>}
    </>
  );
}

/** For one day: the last 14 days with it dark, and a press opens another. For a range: its days, and a press says the money. */
function MoneyBars({ answer, view, locale, onPeriod }: Shown) {
  const t = reportCopy[locale], [chosen, setChosen] = useState<string | null>(null);
  const range = isRange(view.period) ? view.period : null, held = new Set(dayList(answer));
  const data: SalesData = answer.sales;
  const bars = moneyBars(data, range ?? "30").bars.filter((bar) => range || held.has(bar.key));
  if (bars.length < 2 || !bars.some((bar) => bar.money)) return null;
  const pressed = range ? bars.find((bar) => bar.key === chosen) : undefined;
  return (
    <>
      <Bars label={salesCopy[locale].moneyBy.day} chosen={range ? chosen : view.period} onChoose={range ? (key) => setChosen(key === chosen ? null : key) : onPeriod}
        bars={bars.map((bar) => ({ key: bar.key, value: bar.money, label: `${dayTitle(bar.key, view.today, locale)}: ${cash(bar.money, view.currency, locale)}` }))} />
      {range === "7"
        ? <div aria-hidden="true" className="mt-1 flex gap-1 text-xs text-muted-foreground">{bars.map((bar) => <span key={bar.key} className="min-w-0 flex-1 text-center">{dayNames[locale].head[new Date(`${bar.key}T00:00:00Z`).getUTCDay()]}</span>)}</div>
        : <div aria-hidden="true" className="mt-1 flex justify-between text-xs text-muted-foreground"><span>{date(bars[0]!.key, locale)}</span><span>{date(bars[bars.length - 1]!.key, locale)}</span></div>}
      <p aria-live="polite" className={`mt-1 text-sm ${pressed ? "font-medium" : "text-muted-foreground"}`}>
        {pressed ? `${dayTitle(pressed.key, view.today, locale)}: ${cash(pressed.money, view.currency, locale)}` : range ? t.pressBar : t.pressDay}
      </p>
    </>
  );
}

/** One short good line, with its sign. */
export const Good = ({ children }: { children: ReactNode }) => <span className={TONE_TEXT.good}><span aria-hidden="true">✓</span> {children}</span>;
