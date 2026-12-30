// Owns the parts the Sales page's rows open: Items and one item, Offers, Lost orders and How people order. Each takes the
// days already chosen on the page, so nothing here reads. Regular customers is sales-regulars.tsx. Also the whole page as a
// plan without Pro has it (ShortSalesPage): its 7 days, its top 3 items, and the rest named as locked with no number.
import { useMemo, useState, type ReactNode } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { Chip, moneyTone, TONE_TEXT } from "./change";
import { Answer, Bars, HourScale, Line, slotEnd } from "./sales-charts";
import { ProLock } from "../plan-features";
import { adviceCopy } from "./advice/copy";
import { activeSteps, moneySum, neverSold, shortSum, SLOT_HOURS, type Item, type MenuItem, type ShortSales, type Summary } from "./sales";
import { amounts, hour, longDate, salesCopy, type Locale } from "./sales-copy";
import { money } from "./sales-money";

export type PartProps = { sum: Summary; currency: string; locale: Locale };
const heading = "mt-6 mb-1 text-base font-semibold";
const LEAST = 3, MOST = 5, NEVER = 10;
/** A row's arrow only for a clear change, so a list of small numbers is not a list of arrows. */
const CLEAR_PERCENT = 20, CLEAR_COUNT = 3;

export function ItemsPart({ sum, currency, locale, menu, showNever, onItem, before, compared }: PartProps & {
  menu: readonly MenuItem[]; showNever: boolean; onItem: (key: string) => void; before: Summary | null; compared: "7" | "30" | null;
}) {
  const t = salesCopy[locale];
  const [by, setBy] = useState<"quantity" | "minor">("quantity");
  const [all, setAll] = useState(false);
  const ranked = [...sum.items.values()].sort((a, b) => b[by] - a[by] || b.quantity - a.quantity || a.name.localeCompare(b.name));
  const most = all ? ranked : ranked.slice(0, MOST);
  const least = all ? [] : ranked.slice(MOST).reverse().slice(0, LEAST);
  const never = showNever ? neverSold(menu, sum, locale) : [];
  // how much more or less than in the earlier days, by what the list is ordered by
  const arrow = (item: Item) => {
    const was = before?.items.get(item.key);
    if (!was || !was[by] || Math.abs(item.quantity - was.quantity) < CLEAR_COUNT) return null;
    const percent = Math.round((item[by] - was[by]) / was[by] * 100);
    if (Math.abs(percent) < CLEAR_PERCENT) return null;
    return <span className={`ms-2 font-semibold whitespace-nowrap tabular-nums ${TONE_TEXT[moneyTone(percent)]}`}><span aria-hidden="true">{percent > 0 ? "▲" : "▼"}</span> <bdi>{percent > 0 ? "+" : "−"}{Math.abs(percent)}%</bdi></span>;
  };
  const row = (item: Item) => (
    <Line key={item.key} name={item.name} onPress={() => onItem(item.key)} value={by === "quantity" ? item.quantity : money(item.minor, currency, locale)}
      under={<>{by === "quantity" ? money(item.minor, currency, locale) : t.sold(item.quantity)}{arrow(item)}</>} />
  );
  const best = [...sum.items.values()].sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name))[0];
  return (
    <>
      {best && <Answer>{t.sells(best.name)}</Answer>}
      <div className="grid grid-cols-2 gap-2" role="group" aria-label={t.order}>
        {(["quantity", "minor"] as const).map((key) => (
          <Button key={key} type="button" className="h-11" variant={by === key ? "default" : "secondary"} aria-pressed={by === key} onClick={() => setBy(key)}>{key === "quantity" ? t.byNumber : t.byMoney}</Button>
        ))}
      </div>
      <p className="mt-2 text-sm text-muted-foreground">{t.itemMoney}{compared && before ? ` ${t.arrows(compared)}` : ""}</p>
      {ranked.length === 0 ? <p className="py-6 text-sm text-muted-foreground">{t.noSales}</p> : (
        <>
          <h3 className={heading}>{t.most}</h3>
          <ul>{most.map(row)}</ul>
          {!all && ranked.length > MOST + LEAST && <Button type="button" variant="outline" className="mt-3 h-11 w-full" onClick={() => setAll(true)}>{t.showAll}</Button>}
        </>
      )}
      {(least.length > 0 || never.length > 0) && ranked.length > 0 && (
        <>
          <h3 className={heading}>{t.least}</h3>
          <ul>
            {least.map(row)}
            {(all ? never : never.slice(0, NEVER)).map((name) => <Line key={`never-${name}`} name={name} under={t.never} value={0} />)}
          </ul>
          {!all && never.length > NEVER && <Button type="button" variant="ghost" className="mt-1 h-11 w-full" onClick={() => setAll(true)}>{t.more(never.length - NEVER)}</Button>}
        </>
      )}
      {sum.pairs.length > 0 && (
        <>
          <h3 className={heading}>{t.together}</h3>
          <ul>
            {sum.pairs.slice(0, MOST).map((pair) => (
              <Line key={`${pair.first} ${pair.second}`} name={`${sum.items.get(pair.first)?.name} + ${sum.items.get(pair.second)?.name}`} value={t.inOrders(pair.orders)} />
            ))}
          </ul>
        </>
      )}
    </>
  );
}

export function ItemPart({ sum, currency, locale, itemKey, changed }: PartProps & { itemKey: string; changed: number | null }) {
  const t = salesCopy[locale];
  const [chosen, setChosen] = useState<string | null>(null);
  const item = sum.items.get(itemKey);
  if (!item) return <p className="py-6 text-sm text-muted-foreground">{t.noSales}</p>;
  const hours = activeSteps(item.hours);
  const busiest = item.when.indexOf(Math.max(...item.when));
  const from = (busiest % 12) * SLOT_HOURS;
  const partners = sum.pairs.flatMap((pair) => pair.first === itemKey ? [{ key: pair.second, orders: pair.orders }] : pair.second === itemKey ? [{ key: pair.first, orders: pair.orders }] : []).slice(0, MOST);
  const pressed = chosen === null ? null : Number(chosen);
  return (
    <>
      <Answer>{t.mostOn(Math.floor(busiest / 12), hour(from, locale), hour(slotEnd(from), locale))}</Answer>
      <p className="text-3xl font-semibold tracking-tight tabular-nums">{money(item.minor, currency, locale)}</p>
      <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">{t.sold(item.quantity)}
        {changed !== null && <Chip tone={moneyTone(changed)} up={moneyTone(changed) === "same" ? null : changed > 0}>{t.itemChange(changed)}</Chip>}</p>
      <p className="text-sm text-muted-foreground">{t.itemMoney}</p>
      {hours.length > 0 && (
        <>
          <h3 className={heading}>{t.whenItSells}</h3>
          <Bars label={t.whenItSells} chosen={chosen} onChoose={setChosen}
            bars={hours.map((at) => ({ key: String(at), value: item.hours[at]!, label: `${hour(at, locale)}: ${t.sold(item.hours[at]!)}` }))} />
          <HourScale hours={hours} locale={locale} />
          <p className="mt-2 text-sm text-muted-foreground" aria-live="polite">
            {pressed === null ? "" : `${hour(pressed, locale)} · ${t.sold(item.hours[pressed]!)}`}
          </p>
        </>
      )}
      {item.options.length > 0 && (
        <>
          <h3 className={heading}>{t.choices}</h3>
          <ul>{item.options.map((option) => <Line key={option.label} name={option.label} value={option.quantity} valueUnder={option.minor > 0 ? `+ ${money(option.minor, currency, locale)}` : undefined} />)}</ul>
        </>
      )}
      {partners.length > 0 && (
        <>
          <h3 className={heading}>{t.bought}</h3>
          <ul>{partners.map((partner) => <Line key={partner.key} name={sum.items.get(partner.key)?.name} value={partner.orders} />)}</ul>
        </>
      )}
    </>
  );
}

export function OffersPart({ sum, currency, locale }: PartProps) {
  const t = salesCopy[locale];
  const meals = [...sum.items.values()].filter((item) => item.meal).sort((a, b) => b.minor - a.minor);
  if (!sum.offers.length && !meals.length) return <p className="py-6 text-sm text-muted-foreground">{t.noOfferUse}</p>;
  return (
    <>
      <Answer>{sum.offers[0] ? t.offerMost(sum.offers[0].name) : t.mealMost(meals[0]!.name)}</Answer>
      {sum.offers.length > 0 && (
        <>
          <h3 className={heading}>{t.orderOffers}</h3>
          <ul>{sum.offers.map((offer) => <Line key={offer.key} name={offer.name} under={t.used(offer.orders)} value={amounts(offer.money, currency, locale)}
            valueUnder={offer.offMinor > 0 ? t.off(money(offer.offMinor, currency, locale)) : undefined} />)}</ul>
          <p className="mt-2 text-sm text-muted-foreground">{t.offerNote}</p>
        </>
      )}
      {meals.length > 0 && (
        <>
          <h3 className={heading}>{t.mealOffers}</h3>
          <ul>{meals.map((meal) => <Line key={meal.key} name={meal.name} under={t.sold(meal.quantity)} value={money(meal.minor, currency, locale)} />)}</ul>
          <p className="mt-2 text-sm text-muted-foreground">{t.itemMoney}</p>
        </>
      )}
    </>
  );
}

export function LostPart({ sum, currency, locale, compared }: PartProps & { compared: { now: number; before: number; days: number } | null }) {
  const t = salesCopy[locale];
  // fewer lost orders than before is the good news here
  const moved = compared ? compared.now - compared.before : 0;
  const lostMoney = (value: Record<string, number>) => <span className={TONE_TEXT.bad}><bdi>{Object.entries(value).filter(([, minor]) => minor > 0)
    .map(([code, minor]) => money(-minor, code, locale, true)).join(" · ") || money(0, currency, locale)}</bdi></span>;
  const change = compared && (compared.now > 0 || compared.before > 0) && (
    <p className="mb-3 flex flex-wrap items-center gap-2 text-sm" data-sales-compared>
      <Chip tone={moved < 0 ? "good" : moved > 0 ? "bad" : "same"} up={moved ? moved > 0 : null}>{t.lostChange(Math.abs(moved), moved > 0)}</Chip>
      <span className="text-muted-foreground">{t.lostCounts(compared.now, compared.before, compared.days)}</span>
    </p>
  );
  const rows = [
    { key: "cancelled", name: t.cancelled, ...sum.lost.cancelled },
    { key: "waiting", name: t.waiting, ...sum.lost.waiting },
  ].filter((row) => row.orders > 0);
  const fake = sum.fake > 0 ? <p className="pt-3 text-sm text-muted-foreground">{t.fake(sum.fake)}</p> : null;
  if (!rows.length) return <><p className="pt-6 pb-2 text-sm text-muted-foreground">{t.none}</p>{change}{fake}</>;
  const worth: Record<string, number> = {};
  for (const row of rows) for (const [code, minor] of Object.entries(row.money)) worth[code] = (worth[code] ?? 0) + minor;
  const orders = rows.reduce((total, row) => total + row.orders, 0);
  return (
    <>
      <Answer>{Object.values(worth).some(Boolean) ? t.lostWorth(orders, amounts(worth, currency, locale)) : t.lostLine(orders)}</Answer>
      {change}
      <ul>{rows.map((row) => <Line key={row.key} name={row.name} under={t.count(row.orders)} value={lostMoney(row.money)} />)}</ul>
      {fake}
    </>
  );
}

/** Whole percents of the three order types that add up to 100. */
export function shares(counts: readonly number[]): number[] {
  const total = counts.reduce((a, b) => a + b, 0);
  if (!total) return counts.map(() => 0);
  const exact = counts.map((count) => count / total * 100), whole = exact.map(Math.floor);
  const order = exact.map((value, index) => ({ index, rest: value - whole[index]! })).sort((a, b) => b.rest - a.rest);
  for (let left = 100 - whole.reduce((a, b) => a + b, 0), at = 0; left > 0; left -= 1, at += 1) whole[order[at]!.index]! += 1;
  return whole;
}

/** The order type with most confirmed orders. */
export const mostKind = (sum: Summary) => (["dine_in", "delivery", "pickup"] as const).reduce((best, kind) => sum.modes[kind].orders > sum.modes[best].orders ? kind : best);

export function HowPart({ sum, currency, locale }: PartProps) {
  const t = salesCopy[locale];
  const kinds = [{ key: "dine_in", name: t.tables, shade: "bg-foreground" }, { key: "delivery", name: t.delivery, shade: "bg-foreground/50" },
    { key: "pickup", name: t.pickup, shade: "bg-foreground/20" }] as const;
  const percent = shares(kinds.map((kind) => sum.modes[kind.key].orders));
  const average = (kind: (typeof kinds)[number]["key"]) => {
    const { priced, orders, money: paid } = sum.modes[kind];
    return priced ? t.average(amounts(Object.fromEntries(Object.entries(paid).map(([code, minor]) => [code, Math.round(minor / priced)])), currency, locale), priced < orders) : "";
  };
  const busiest = sum.tables.slice(0, 3).map(([table]) => t.table(table)).join(locale === "ar" ? "، " : ", ");
  if (!percent.some(Boolean)) return <p className="py-6 text-sm text-muted-foreground">{t.none}</p>;
  return (
    <>
      <Answer>{t.mostKind[mostKind(sum)]}</Answer>
      <div className="flex h-4 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={t.share(percent[0]!, percent[1]!, percent[2]!)}>
        {kinds.map((kind, index) => percent[index]! > 0 && <span key={kind.key} className={kind.shade} style={{ width: `${percent[index]}%` }} />)}
      </div>
      <ul className="mt-3">
        {kinds.map((kind) => sum.modes[kind.key].orders > 0 && (
          <Line key={kind.key} name={kind.name} value={sum.modes[kind.key].orders}
            under={[average(kind.key), kind.key === "dine_in" && busiest ? t.busiest(busiest) : ""].filter(Boolean).join(" · ")} />
        ))}
        {sum.confirmSeconds !== null && <Line name={t.confirmTime} under={t.usually} value={t.minutes(sum.confirmSeconds)} />}
      </ul>
    </>
  );
}

/** Sales without Pro. Everything shown is in the short answer; a locked row has a name only, and nothing opens. `children`: the
 * rows this plan can open (regular customers, page presses). */
export function ShortSalesPage({ sales, locale, children }: { sales: ShortSales; locale: Locale; children: ReactNode }) {
  const t = salesCopy[locale];
  const [bar, setBar] = useState<string | null>(null);
  const { orders, unpriced, money: total, bars } = useMemo(() => shortSum(sales), [sales]);
  const currency = Object.keys(total)[0] ?? "EGP";
  const pressed = bars.find((each) => each.key === bar);
  const locked = [t.olderDays, t.compare, adviceCopy[locale].title, t.busy, t.items, t.offers, t.lost, t.how];
  return (
    <section data-sales-part="" data-sales-short>
      <p className="mt-2 text-sm text-muted-foreground">{t.lastDays}</p>
      {!orders ? <p className="py-4 text-sm text-muted-foreground">{t.noneConfirmed}</p> : (
        <>
          <p className="text-4xl font-semibold tracking-tight tabular-nums">{amounts(total, currency, locale)}</p>
          <p className="mt-1 text-sm text-muted-foreground">{t.confirmed(orders)}</p>
          {unpriced > 0 && <p className="text-sm text-muted-foreground">{t.unpriced(unpriced)}</p>}
          {/* orders with no price have no bars to draw */}
          {moneySum(total) > 0 && (
            <>
              <h3 className="mt-6 mb-2 text-base font-semibold">{t.moneyBy.day}</h3>
              <Bars label={t.moneyBy.day} chosen={bar} onChoose={setBar}
                bars={bars.map((each) => ({ key: each.key, value: each.money, label: `${longDate(each.key, locale)}: ${money(each.money, currency, locale)}, ${t.count(each.orders)}` }))} />
              <p className="mt-2 min-h-5 text-sm text-muted-foreground" aria-live="polite">
                {pressed ? `${longDate(pressed.key, locale)} · ${money(pressed.money, currency, locale)} · ${t.count(pressed.orders)}` : ""}
              </p>
            </>
          )}
          {sales.top.length > 0 && (
            <>
              <h3 className={heading}>{t.most}</h3>
              <ul>{sales.top.map((item, index) => <Line key={index} name={locale === "ar" ? item.ar : item.name} value={item.quantity}
                under={item.minor > 0 ? money(item.minor, currency, locale) : undefined} />)}</ul>
              {sales.top.some((item) => item.minor > 0) && <p className="mt-2 text-sm text-muted-foreground">{t.itemMoney}</p>}
            </>
          )}
        </>
      )}
      <ul className="mt-6 border-t">{children}</ul>
      <h3 className="mt-6 mb-2 text-base font-semibold">{t.withPro}</h3>
      <ProLock feature="fullSales" locale={locale} />
      <ul className="mt-2" data-sales-locked>
        {locked.map((name) => <Line key={name} name={name} value={<span className="text-sm text-muted-foreground">Pro</span>} />)}
      </ul>
    </section>
  );
}
