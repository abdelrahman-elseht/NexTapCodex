// The open order's items, each with a button that copies its menu name alone, the customer's note, then the money: one
// discount to copy and the total (where the exact discount is not known, each offer with its amount instead). The bill with each price is in Details (open-parts.tsx).
import { ItemOption, orderLineWords, OrderOffers } from "../../order-lines";
import { orderMoney, plainAmount, posDiscount } from "../../order-money";
import type { PagerOrder } from "../../pager-order";
import { cashierLines, useWholeOrder } from "../../whole-order";
import { CopyButton } from "./copy";
import type { Locale } from "./words";

/** `base`: the cashier phone's address, to read the rest of an order too big for its notification. */
export function Items({ order, locale, base }: { order: PagerOrder; locale: Locale; base: string }) {
  const { items, truncated } = useWholeOrder(order, cashierLines(base));
  const t = orderLineWords(locale), ar = locale === "ar";
  return <div className="grid min-w-0 gap-2">
    {items.length ? <ul data-help="tour.order.items" className="grid gap-1">
      {items.map((item, index) => (
        <li key={index} className="flex min-w-0 items-start gap-2.5">
          {/* the item's own direction (the warning under it: the screen's); the button stays at the screen's end */}
          <div dir="auto" className="min-w-0 flex-1 pt-2 text-start break-words">
            <p className="text-lg leading-6.5 font-semibold"><span className="tabular-nums" dir="ltr">{item.q}×</span> {item.n}</p>
            {item.x && <p className="text-sm font-semibold text-amber-700"><bdi dir={ar ? "rtl" : "ltr"} data-testid="item-warning">⚠ {t[item.x]}</bdi></p>}
            {item.o?.length ? <ul className="ps-5 text-base leading-6">{item.o.map((option, at) => <li key={at} dir="auto" className="text-start"><ItemOption text={option} /></li>)}</ul> : null}
          </div>
          <CopyButton ar={ar} name={ar ? "اسم الصنف" : "the item's name"} text={item.n} testid="copy-item" help="tour.order.copy-item" />
        </li>
      ))}
    </ul> : <p className="text-muted-foreground">{t.none}</p>}
    {truncated > 0 && <p className="text-sm text-muted-foreground">{t.more(truncated)}</p>}
    {order.note && <p data-testid="order-note" data-help="tour.order.note" className="border-s-4 border-current ps-3 text-base break-words"><span className="font-semibold">{t.note}: </span><span dir="auto">{order.note}</span></p>}
  </div>;
}

/** `order`: as read with a gift staff put on it (../../../order-gift/store.ts). */
export function OrderTotals({ order, locale }: { order: PagerOrder; locale: Locale }) {
  const prices = order.prices, off = posDiscount(order), t = orderLineWords(locale), ar = locale === "ar";
  const money = (minor: number) => orderMoney(minor, prices!.currency, locale, true);
  if (!prices || !off) return <>
    {order.offers?.length ? <div className="text-sm"><OrderOffers order={order} locale={locale} western /></div> : null}
    {prices && <Total label={t.total} amount={money(prices.total)} />}
  </>;
  return <div className="grid gap-1">
    <div className="flex items-center gap-2.5" data-testid="order-discount" data-help="tour.order.discount">
      <div className="min-w-0 flex-1">
        <p><span className="font-semibold">{ar ? "الخصم" : "Discount"}</span> <bdi className="tabular-nums">{money(off)}</bdi></p>
        {order.offers?.length ? <p className="text-sm break-words text-muted-foreground">{order.offers.map((line, at) => <span key={at}>{at > 0 && " · "}<bdi>{line}</bdi></span>)}</p> : null}
      </div>
      <CopyButton ar={ar} name={ar ? "الخصم" : "the discount"} text={plainAmount(off)} testid="copy-discount" />
    </div>
    <Total label={t.total} amount={money(prices.total)} />
  </div>;
}

const Total = ({ label, amount }: { label: string; amount: string }) => (
  <p data-testid="order-total" data-help="tour.order.total" className="flex items-baseline justify-between gap-3 text-lg font-bold"><span>{label}</span><bdi className="tabular-nums">{amount}</bdi></p>
);
