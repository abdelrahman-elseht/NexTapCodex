// Owns the Sales place of the report page: how many orders and what sold most, the money of each day, the best sellers, what did
// not sell or ran out, how people ordered, and the offers and gifts they used.
import type { ReportPageAnswer } from "@/workers/phase1-foundation/src/domain/report-page";
import type { Locale } from "../order-history/sales-copy";
import { cash, reportCopy, sums } from "./copy";
import { MoneyBars } from "./money-bars";
import { isRange, spanOf, type Period, type View } from "./numbers";
import { answer as answerText, group, heading, Rows } from "./press";

const BEST = 4, UNSOLD = 3;

export function Sales({ answer, view, locale, onPeriod }: { answer: ReportPageAnswer; view: View; locale: Locale; onPeriod: (period: Period) => void }) {
  const t = reportCopy[locale], { sum, best, unsold, soldOut, currency } = view, span = spanOf(view);
  const kinds = (["dine_in", "delivery", "pickup"] as const).filter((kind) => sum.modes[kind].orders > 0).sort((a, b) => sum.modes[b].orders - sum.modes[a].orders);
  const meals = [...sum.items.values()].filter((item) => item.meal).sort((a, b) => b.quantity - a.quantity);
  const offers = [
    ...view.offers.map((offer) => ({ key: offer.key, cells: [offer.name, t.used(offer.orders, sums({ [currency]: offer.offMinor }, currency, locale))] })),
    ...(view.gifts.orders ? [{ key: "gifts", cells: [t.gifts, t.given(view.gifts.orders, sums(view.gifts.money, currency, locale))] }] : []),
    ...meals.map((meal) => ({ key: meal.key, cells: [meal.name, t.meals(meal.quantity, cash(meal.minor, currency, locale))] })),
  ];
  return (
    <>
      <h2 className={answerText}>{sum.orders ? t.salesAnswer(sum.orders, best[0]?.name ?? "", span) : t.noSales(span)}</h2>
      <MoneyBars answer={answer} view={view} locale={locale} onPeriod={onPeriod} />
      {best.length > 0 ? <div data-report-best><Rows title={t.best} heads={[t.number, t.money]} rows={best.slice(0, BEST).map((item) => ({ key: item.key, cells: [item.name, item.quantity, cash(item.minor, currency, locale)] }))} /></div>
        : sum.orders > 0 && <p className={group}>{t.noItems(isRange(view.period))}</p>}
      {(unsold.length > 0 || soldOut.length > 0) && (
        <div data-report-attention>
          <Rows title={t.attention} after={unsold.length > UNSOLD ? t.moreUnsold(unsold.length - UNSOLD) : undefined} rows={[
            ...soldOut.map((name) => ({ key: `out ${name}`, strong: true, cells: [name, t.soldOut(span === "today")] })),
            ...unsold.slice(0, UNSOLD).map((name) => ({ key: name, strong: true, cells: [name, t.notSold[span]] }))]} />
        </div>
      )}
      {kinds.length > 0 && (
        <section className={group} data-report-how>
          <h3 className={heading}>{t.how}</h3>
          <ul className="mt-2 grid grid-cols-3 gap-2 @max-3xs:grid-cols-1">{kinds.map((kind) => <li key={kind}><span className="block text-lg font-semibold tabular-nums">{sum.modes[kind].orders}</span>{t.kinds[kind]}</li>)}</ul>
        </section>
      )}
      {offers.length > 0 && <div data-report-offers><Rows title={t.offers} rows={offers} /></div>}
    </>
  );
}
