// Owns the first tab of the report page, Sales: what needs doing first, what the coming day holds, the money of each day, what
// sold, did not sell and ran out, and two closed lines that say their answer and open in place, one at a time.
import { useState, type ReactNode } from "react";
import { Bars } from "../order-history/sales-charts";
import { moneyBars, type SalesData } from "../order-history/sales";
import { dayNames, hour, salesCopy, type Locale } from "../order-history/sales-copy";
import { Top, type Todo } from "./advice";
import { cash, date, dayTitle, reportCopy, sums } from "./copy";
import { dayList, isRange, type Period, type View } from "./numbers";
import { Arrow, mark } from "./press";
import { heading, Row } from "./sections";
import type { ReportPageAnswer } from "@/workers/phase1-foundation/src/domain/report-page";

const BEST = 4, NAMES = 3;
type Shown = { answer: ReportPageAnswer; view: View; locale: Locale; onPeriod: (period: Period) => void };

export function SalesTab({ todo, ...shown }: Shown & { todo: Todo }) {
  const { answer, view, locale } = shown, t = reportCopy[locale], comma = locale === "ar" ? "، " : ", ";
  return (
    <>
      <Top answer={answer} view={view} todo={todo} locale={locale} />
      <Coming view={view} locale={locale} />
      <MoneyBars {...shown} />
      {view.best.length > 0 ? (
        <>
          <h3 className={heading}>{t.best}</h3>
          <ul className="text-sm">{view.best.slice(0, BEST).map((item) => <Row key={item.key} first={String(item.quantity)} name={item.name} value={cash(item.minor, view.currency, locale)} />)}</ul>
          <p className="text-xs text-muted-foreground">{salesCopy[locale].itemMoney}</p>
        </>
      ) : view.sum.orders > 0 && <p className="mt-3 text-sm">{t.noItems}</p>}
      {(view.unsold.length > 0 || view.soldOut.length > 0) && (
        <div className="mt-2 grid gap-0.5 text-sm">
          {view.unsold.length > 0 && <p data-report-unsold>{t.unsold(view.unsold.slice(0, NAMES).join(comma), Math.max(0, view.unsold.length - NAMES))}</p>}
          {view.soldOut.length > 0 && <p data-report-sold-out>{t.soldOut}: {view.soldOut.join(comma)}</p>}
        </div>
      )}
      <More view={view} locale={locale} />
    </>
  );
}

/** What the coming day holds: booked orders, and what ends with it. */
export function Coming({ view: { next, today, currency }, locale }: { view: View; locale: Locale }) {
  const t = reportCopy[locale];
  if (!next) return null;
  const { booked, ending } = next;
  const worth = booked && Object.values(booked.money).some((minor) => minor > 0) ? sums(booked.money, currency, locale) : "";
  return (
    <section data-report-next className="mb-4 flex gap-2 text-sm @max-3xs:flex-col @max-3xs:gap-0">
      <h3 className="shrink-0 font-semibold">{next.day === today ? t.today : t.tomorrow}</h3>
      <div className="min-w-0 flex-1">
        {booked && <p>{t.booked(booked.orders, hour(booked.first, locale), worth)}</p>}
        {ending.length > 0 && <p>{t.ending(ending.map((each) => each[locale]))}</p>}
      </div>
    </section>
  );
}

function More({ view, locale }: { view: View; locale: Locale }) {
  const t = reportCopy[locale], s = salesCopy[locale], { sum, offers, gifts, currency } = view;
  const [open, setOpen] = useState<"offers" | "how" | null>(null);
  const meals = [...sum.items.values()].filter((item) => item.meal).sort((a, b) => b.quantity - a.quantity);
  const uses = offers.reduce((all, offer) => all + offer.orders, gifts.orders);
  const off: Record<string, number> = { ...gifts.money }, offersOff = offers.reduce((all, offer) => all + offer.offMinor, 0);
  if (offersOff) off[currency] = (off[currency] ?? 0) + offersOff;
  const offWords = (value: Record<string, number>) => Object.values(value).some((minor) => minor > 0) ? t.off(sums(value, currency, locale)) : "";
  const kinds = (["dine_in", "delivery", "pickup"] as const).filter((kind) => sum.modes[kind].orders > 0);
  // the biggest first; sales-parts.tsx has the same, but it brings the owner app's own buttons with it
  kinds.sort((a, b) => sum.modes[b].orders - sum.modes[a].orders);
  const names = { dine_in: s.tables, delivery: s.delivery, pickup: s.pickup };
  const line = (key: "offers" | "how", name: string, answer: string, children: ReactNode) => (
    <li data-report-more={key}>
      <button type="button" aria-expanded={open === key} onClick={() => setOpen(open === key ? null : key)} className="flex min-h-11 w-full items-center gap-2 text-start text-sm outline-none @max-3xs:flex-wrap @max-3xs:gap-y-0 @max-3xs:py-2 focus-visible:ring-2 focus-visible:ring-ring">
        <span className="font-semibold @max-3xs:flex-1">{name}</span>
        <span className="min-w-0 flex-1 text-end tabular-nums @max-3xs:order-last @max-3xs:basis-full @max-3xs:text-start">{answer}</span>
        <span className="shrink-0 text-muted-foreground"><Arrow down={open !== key} up={open === key} /></span>
      </button>
      {open === key && <div className="pb-3 text-sm">{children}</div>}
    </li>
  );
  const someOffers = uses > 0 || meals.length > 0;
  if (!someOffers && !kinds.length) return null;
  return (
    <ul className="mt-2 divide-y border-t">
      {someOffers && line("offers", t.offers, uses ? t.used(uses, offWords(off) ? sums(off, currency, locale) : "") : t.mealsSold(meals.reduce((all, meal) => all + meal.quantity, 0)), (
        <>
          <ul>
            {offers.map((offer) => <Row key={offer.key} first={String(offer.orders)} name={offer.name} value={offWords({ [currency]: offer.offMinor })} />)}
            {gifts.orders > 0 && <Row first={String(gifts.orders)} name={t.gifts} value={offWords(gifts.money)} />}
          </ul>
          {meals.length > 0 && (
            <>
              <h4 className="mt-2 text-muted-foreground">{t.meals}</h4>
              <ul>{meals.map((meal) => <Row key={meal.key} first={String(meal.quantity)} name={meal.name} value={cash(meal.minor, currency, locale)} />)}</ul>
            </>
          )}
        </>
      ))}
      {kinds.length > 0 && line("how", t.how, t.mostBy(names[kinds[0]!], sum.modes[kinds[0]!].orders, sum.orders), (
        <ul>{kinds.map((kind) => <Row key={kind} first={String(sum.modes[kind].orders)} name={names[kind]} value={sum.modes[kind].priced ? sums(sum.modes[kind].money, currency, locale) : ""} />)}</ul>
      ))}
    </ul>
  );
}

/** For one day: the last 14 days with it dark, and a press opens another. For a range: its days, and a press says the money. */
export function MoneyBars({ answer, view, locale, onPeriod }: Shown) {
  const t = reportCopy[locale], [chosen, setChosen] = useState<string | null>(null);
  const range = isRange(view.period) ? view.period : null, held = new Set(dayList(answer));
  const data: SalesData = answer.sales;
  const bars = moneyBars(data, range ?? "30").bars.filter((bar) => range || held.has(bar.key));
  if (bars.length < 2 || !bars.some((bar) => bar.money)) return null;
  const pressed = range ? bars.find((bar) => bar.key === chosen) : undefined;
  return (
    <>
      <h3 className="mb-1 text-sm font-semibold">{salesCopy[locale].moneyBy.day}</h3>
      <Bars label={salesCopy[locale].moneyBy.day} chosen={range ? chosen : view.period} onChoose={range ? (key) => setChosen(key === chosen ? null : key) : onPeriod}
        bars={bars.map((bar) => ({ key: bar.key, value: bar.money, label: `${dayTitle(bar.key, view.today, locale)}: ${cash(bar.money, view.currency, locale)}` }))} />
      {range === "7"
        ? <div aria-hidden="true" className={`mt-1 flex gap-1 text-muted-foreground ${mark}`}>{bars.map((bar) => <span key={bar.key} className="min-w-0 flex-1 text-center">{dayNames[locale].head[new Date(`${bar.key}T00:00:00Z`).getUTCDay()]}</span>)}</div>
        : <div aria-hidden="true" className="mt-1 flex justify-between text-xs text-muted-foreground @max-3xs:grid @max-3xs:grid-cols-2"><span>{date(bars[0]!.key, locale)}</span>{!range && <span className="@max-3xs:order-last @max-3xs:col-span-2 @max-3xs:text-center">{t.pressDay}</span>}<span className="@max-3xs:text-end">{date(bars[bars.length - 1]!.key, locale)}</span></div>}
      {range && <p aria-live="polite" className={`mt-1 text-sm ${pressed ? "font-medium" : "text-muted-foreground"}`}>{pressed ? `${dayTitle(pressed.key, view.today, locale)}: ${cash(pressed.money, view.currency, locale)}` : t.pressBar}</p>}
    </>
  );
}
