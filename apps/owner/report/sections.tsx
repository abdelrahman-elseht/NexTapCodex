// Owns the Lost, Late and Hours tabs of the report page: each one's answer in a plain sentence, its drawing and its short list.
// Sales is sales-tab.tsx, and what to do is advice.tsx.
import type { ReactNode } from "react";
import { wallTime } from "@/apps/shared/clock";
import { TONE_TEXT } from "../order-history/change";
import { hour, salesCopy, type Locale } from "../order-history/sales-copy";
import { Pending, type Section } from "./advice";
import { date, reportCopy, sums } from "./copy";
import { HourBars } from "./hour-bars";
import { isRange, stretches, type View } from "./numbers";
import { whole } from "./press";

const WAITS = 3, STRETCHES = 2;
type Shown = { view: View; locale: Locale };
type Timed = Exclude<Section, "sales">;

/** The topic in one full sentence. `good`: nothing went wrong. */
export function answerOf(section: Timed, { lost, late, timed, quiet: shut, hours, currency }: View, locale: Locale): { text: string; good: boolean } {
  const t = reportCopy[locale], comma = locale === "ar" ? "، " : ", ";
  if (section === "lost") return lost.orders
    ? { text: t.lostAnswer(lost.orders, Object.keys(lost.money).length ? sums(lost.money, currency, locale) : ""), good: false } : { text: t.noneLost, good: true };
  if (section === "late") return !timed ? { text: t.notTimed, good: false }
    : late.orders ? { text: t.lateAnswer(late.orders, late.minutes), good: false } : { text: t.noneLate(late.minutes), good: true };
  const quiet = shut ? stretches(hours, shut.quiet) : [];
  return { good: false, text: quiet.length ? t.quiet(quiet.slice(0, STRETCHES).map(([from, to]) => t.stretch(hour(from, locale), hour(to, locale))).join(comma), Math.max(0, quiet.length - STRETCHES)) : shut ? t.noQuiet : "" };
}

export function Topic({ section, view, locale }: Shown & { section: Timed }) {
  const t = reportCopy[locale], { text, good } = answerOf(section, view, locale);
  return (
    <>
      {section === "lost" && <div className="empty:hidden mb-2"><Pending view={view} locale={locale} /></div>}
      {text && <p className={`font-semibold ${good ? TONE_TEXT.good : ""}`}>{good && <span aria-hidden="true">✓ </span>}{text}</p>}
      {section === "late" && view.sum.confirmSeconds !== null && <p className="text-sm text-muted-foreground" data-report-usual>{t.usual(view.sum.confirmSeconds)}</p>}
      <div className="mt-3 empty:hidden">
        {section === "hours" ? <HourBars view={view} mark="quiet" locale={locale} /> : section === "lost" ? <Lost view={view} locale={locale} /> : <Late view={view} locale={locale} />}
      </div>
    </>
  );
}

function Lost({ view, locale }: Shown) {
  const t = reportCopy[locale];
  return (
    <>
      {view.lost.byHour.some(Boolean) && <HourBars view={view} mark="lost" locale={locale} />}
      {view.lost.orders > 0 && (
        <ul className="mt-3 text-sm">
          {([["cancelled", t.cancelled], ["waiting", t.waiting]] as const).filter(([key]) => view.lost[key] > 0).map(([key, name]) => {
            const worth = Object.fromEntries(Object.entries(view.sum.lost[key].money).filter(([, minor]) => minor > 0));
            return <Row key={key} first={String(view.lost[key])} name={name} value={Object.keys(worth).length ? sums(worth, view.currency, locale) : ""} />;
          })}
        </ul>
      )}
      <Fake view={view} locale={locale} />
    </>
  );
}
/** Orders staff marked fake: counted nowhere, and said so. */
export const Fake = ({ view, locale }: Shown) => view.sum.fake > 0 ? <p className="mt-1 text-sm text-muted-foreground" data-report-fake>{salesCopy[locale].fake(view.sum.fake)}</p> : null;

function Late({ view, locale }: Shown) {
  const t = reportCopy[locale];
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

export const heading = "mt-3 mb-0.5 text-sm font-semibold";
/** One line of a short list: a count, what it counts, and a value at the end (under them when the text is very large). */
export function Row({ first, name, value, wide = false, quiet = false }: { first: string; name: string; value: ReactNode; wide?: boolean; quiet?: boolean }) {
  return (
    <li className="flex items-baseline gap-2 py-0.5 @max-3xs:flex-wrap @max-3xs:gap-y-0">
      <span className={`shrink-0 font-semibold tabular-nums ${wide ? "w-14" : "min-w-7"}`}>{first}</span>
      <span className={`min-w-0 flex-1 ${whole}`}><bdi>{name}</bdi></span>
      <span className={`shrink-0 tabular-nums @max-3xs:basis-full @max-3xs:text-end ${quiet ? "text-muted-foreground" : ""}`}><bdi>{value}</bdi></span>
    </li>
  );
}
