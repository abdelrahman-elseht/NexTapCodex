// Shows one pager order so a cashier reads it at a glance on a phone: where it goes (table, delivery or pickup) and the
// guest's name, then one item per line with its quantity, each option on its own line under the item, and the address,
// delivery instructions and note set apart. Used by the order page (order-page.tsx), counter mode (../counter-ring/)
// and order history. Item and option lines each take their own text direction (English left to right on an Arabic screen).
// A priced order (the server priced it from the published menu) also shows each line's price, the lines the page no
// longer offers (left out of the total), the offers with their amounts and the totals staff charge.
// Colours are inherited, so the same lines read on the red ringing screen and on a white card; only the sold-out line is
// amber, and `onRed` (the red ringing screen) turns it into bold inherited white text.
import { orderMoney } from "./order-money";
import type { CardStanding, PagerOrder } from "./pager-order";
import { arCount, enCount } from "@/apps/shared/plural";
import { Fragment, type ReactNode } from "react";
import { Gift } from "lucide-react";

export { orderMoney };

const words = {
  en: { table: (t: string) => `Table ${t}`, delivery: "Delivery", pickup: "Pickup", address: "Delivery address", building: "Building / floor / apartment", pickupTime: "Pickup", instructions: "Delivery instructions",
    note: "Note", offers: "Offers", onOffer: "Offer price", taken: (n: number) => `Free items taken: ${n}`, stamps: (n: number, of: number) => `Stamps ${n} of ${of}`, ready: (n: number) => `${enCount(n, "free item")} ready`, newCard: "New to stamps", none: "No items in this order.", more: (n: number) => `${enCount(n, "more item")} did not fit in the notification.`,
    gone: "No longer on the menu, not in the total", not_on_menu: "Not on the menu, not in the total", sold_out: "Sold out, not in the total", off_time: "Outside its menu time, not in the total", option: "A choice is missing or not on the menu, not in the total. Ask the customer.", unchecked: "Price and choices not checked. Ask the customer.",
    giftLine: (name: string) => `Gift: ${name}`, subtotal: "Subtotal", service: "Service", tax: "Tax", deliveryFee: "Delivery fee", total: "Total" },
  ar: { table: (t: string) => `طاولة ${t}`, delivery: "توصيل", pickup: "استلام", address: "عنوان التوصيل", building: "المبنى / الطابق / الشقة", pickupTime: "الاستلام", instructions: "تعليمات التوصيل",
    note: "ملاحظة", offers: "العروض", onOffer: "سعر العرض", taken: (n: number) => `هدايا أخذها: ${n}`, stamps: (n: number, of: number) => `الأختام ${n} من ${of}`, ready: (n: number) => `هدايا جاهزة: ${n}`, newCard: "جديد على الأختام", none: "لا توجد أصناف في هذا الطلب.", more: (n: number) => `لم تتسع الرسالة لعرض ${arCount(n, ["صنف آخر", "صنفين آخرين", "أصناف أخرى", "صنفًا آخر"])}.`,
    gone: "لم يعد في القائمة، ليس في الإجمالي", not_on_menu: "ليس في القائمة، ليس في الإجمالي", sold_out: "نفد، ليس في الإجمالي", off_time: "خارج وقت تقديمه، ليس في الإجمالي", option: "اختيار ناقص أو ليس في القائمة، ليس في الإجمالي. راجع العميل.", unchecked: "لم يتم التحقق من السعر والاختيارات. راجع العميل.",
    giftLine: (name: string) => `الهدية: ${name}`, subtotal: "المجموع الفرعي", service: "الخدمة", tax: "الضريبة", deliveryFee: "رسوم التوصيل", total: "الإجمالي" },
};

/** The words of an order's lines, for the screen that lays them out itself (counter/orders/items.tsx, contact.tsx). */
export const orderLineWords = (locale: "en" | "ar") => words[locale];

/** The order's offers on one line, each with its amount on a priced order ("Discount 10% −EGP 12.00 · Free delivery −EGP 25.00"). Each
 * keeps its own direction, so two English names on an Arabic screen do not run into each other. */
export function OrderOffers({ order, locale, western }: { order: PagerOrder; locale: "en" | "ar"; western?: boolean }) {
  return <p className="break-words"><span className="font-semibold">{words[locale].offers}: </span>{order.offers?.map((line, at) => (
    <Fragment key={at}>{at > 0 && " · "}<bdi className="inline-block">{line}{order.offerMinors && order.prices ? <> <bdi className="whitespace-nowrap">−{orderMoney(order.offerMinors[at]!, order.prices.currency, locale, western)}</bdi></> : null}</bdi></Fragment>
  ))}</p>;
}

/** "Table 2 · Mona", "Delivery · Ali" or "Pickup". */
export function orderHeading(order: Pick<PagerOrder, "mode" | "table" | "name">, locale: "en" | "ar"): string {
  const t = words[locale];
  const where = order.mode ? t[order.mode] : t.table(order.table);
  return order.name ? `${where} · ${order.name}` : where;
}

/** Where the order goes, as a coloured tag a cashier tells apart at a glance: green table, blue delivery, purple pickup. */
export function OrderKind({ order, locale }: { order: Pick<PagerOrder, "mode" | "table">; locale: "en" | "ar" }) {
  const t = words[locale];
  const tone = order.mode === "delivery" ? "bg-sky-100 text-sky-950" : order.mode === "pickup" ? "bg-violet-100 text-violet-950" : "bg-emerald-100 text-emerald-950";
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-sm font-bold ${tone}`}>{order.mode ? t[order.mode] : t.table(order.table)}</span>;
}

/** "Choose your drink: Latte" shows the choice in bold after a lighter label. */
export function ItemOption({ text }: { text: string }) {
  const cut = text.lastIndexOf(": ");
  if (cut <= 0) return <span className="font-medium">{text}</span>;
  return <><span className="opacity-75">{text.slice(0, cut)}: </span><span className="font-medium">{text.slice(cut + 2)}</span></>;
}

/** The customer's loyalty card before this order: the free items they have taken, their stamps, and a ready free item. */
export function CardLine({ card, locale }: { card: CardStanding; locale: "en" | "ar" }) {
  const t = words[locale];
  return (
    <p data-testid="order-card-line" className="flex max-w-full items-start gap-1.5 text-base leading-snug font-semibold [@media(max-height:700px)]:text-sm">
      <Gift aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span className="min-w-0 break-words">
        {card.taken || card.stamps || card.ready ? <><span className="font-extrabold">{t.taken(card.taken)}</span> · {t.stamps(card.stamps, card.needed)}</> : t.newCard}
        {card.ready > 0 && <span className="ms-1 inline-block rounded-md bg-amber-200 px-1.5 font-extrabold text-neutral-950">{t.ready(card.ready)}</span>}
      </span>
    </p>
  );
}

function Fact({ label, value, dir }: { label: string; value: string; dir?: "ltr" }) {
  return <p className="break-words"><span className="font-semibold">{label}: </span><span dir={dir ?? "auto"}>{value}</span></p>;
}

/** The order as the cashier's red screen lists it (../counter-ring/ring-order.tsx), dark on white with nothing faded: the
 * note first on yellow, then the offers and discounts on green with their amounts (above the items, so a long order never
 * hides them), `before` (the warnings), each item with its quantity in a column of its own, "Offer price" on a discounted
 * one and its choices under it, then address and pickup time. On a priced order each item's amount (quantity and choices included) stands at the
 * screen's end of its line, whatever language the item is in, so the prices read as one column. No bill. */
export function OrderSlip({ order, locale, before }: { order: PagerOrder; locale: "en" | "ar"; before?: ReactNode }) {
  const t = words[locale];
  return (
    <div className="grid min-w-0 gap-3 text-start [@media(max-height:700px)]:gap-2">
      {order.note && <p data-ring-part className="rounded-lg bg-amber-200 px-3 py-2 text-lg break-words [@media(max-height:700px)]:py-1 [@media(max-height:700px)]:text-base"><span className="font-extrabold">{t.note}: </span><span dir="auto">{order.note}</span></p>}
      {order.offers?.length ? (
        <div data-ring-part data-testid="ring-offers" className="rounded-lg bg-emerald-100 px-3 py-2 text-lg text-emerald-950 [@media(max-height:700px)]:py-1 [@media(max-height:700px)]:text-base">
          <p className="font-extrabold">{t.offers}</p>
          <ul>
            {order.offers.map((line, at) => (
              <li key={at} className="flex items-start gap-2">
                <span className="min-w-0 flex-1 break-words" dir="auto">{line}</span>
                {order.offerMinors && order.prices && <bdi className="shrink-0 font-semibold whitespace-nowrap tabular-nums">−{orderMoney(order.offerMinors[at]!, order.prices.currency, locale)}</bdi>}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {before}
      {order.items.length ? (
        <ul className="grid gap-3 [@media(max-height:700px)]:gap-2">
          {order.items.map((item, index) => (
            <li key={index} data-ring-item className="flex min-w-0 items-start gap-2">
              <div dir="auto" className="grid min-w-0 flex-1 grid-cols-[2.75rem_minmax(0,1fr)] items-baseline gap-x-1 text-start">
                <span className="text-xl font-extrabold tabular-nums [@media(max-height:700px)]:text-lg" dir="ltr">{item.q}×</span>
                <div className="min-w-0 break-words">
                  <p className="text-xl font-bold [@media(max-height:700px)]:text-lg">{item.n}</p>
                  {item.d ? <p><span className="rounded-md bg-emerald-100 px-2 text-base font-bold text-emerald-950" data-testid="ring-on-offer">{t.onOffer}</span></p> : null}
                  {item.x ? <p className="text-base font-bold text-red-700">⚠ {t[item.x]}</p> : null}
                  {item.o?.length ? <ul className="text-lg [@media(max-height:700px)]:text-base">{item.o.map((option, at) => <li key={at} dir="auto" className="text-start">{option}</li>)}</ul> : null}
                </div>
              </div>
              {item.p !== undefined && order.prices && <bdi className="shrink-0 text-lg font-semibold whitespace-nowrap tabular-nums [@media(max-height:700px)]:text-base" data-testid="ring-price">{orderMoney(item.p, order.prices.currency, locale)}</bdi>}
            </li>
          ))}
        </ul>
      ) : <p>{t.none}</p>}
      {order.truncated > 0 && <p data-ring-part>{t.more(order.truncated)}</p>}
      {order.details || order.building || order.instructions ? (
        <div data-ring-part className="grid gap-2 text-lg">
          {order.details && <Fact label={order.mode === "pickup" ? t.pickupTime : t.address} value={order.details} />}
          {order.building && <Fact label={t.building} value={order.building} />}
          {order.instructions && <Fact label={t.instructions} value={order.instructions} />}
        </div>
      ) : null}
    </div>
  );
}

/** The order's lines. `large` is for the full-screen ringing view; `max` shows only the first items (a list row); `onRed` is for lines drawn on the red ringing screen.
 * Order history and the order's own page read a size up (`roomy`); `money={false}` leaves the amounts out. */
export function OrderLines({ order, locale, large = false, max, onRed = false, roomy = false, money: priced = true, page = false }: { order: PagerOrder; locale: "en" | "ar"; large?: boolean; max?: number; onRed?: boolean; roomy?: boolean; money?: boolean;
  /** The order's own page: the note first behind a side bar, then the address and offers as plain lines, no box. */ page?: boolean }) {
  const t = words[locale];
  const items = max ? order.items.slice(0, max) : order.items;
  const hidden = order.items.length - items.length + order.truncated;
  const extras = order.details || order.building || order.instructions || order.note || order.offers?.length;
  const prices = order.prices;
  const money = (minor: number) => orderMoney(minor, prices?.currency ?? "EGP", locale);
  return (
    <div className={`grid min-w-0 gap-2 text-start ${large ? "text-xl" : roomy ? "text-lg" : "text-sm"}`}>
      {roomy && order.card && <CardLine card={order.card} locale={locale} />}
      {items.length ? (
        <ul className={`grid ${large ? "gap-3" : "gap-1.5"}`}>
          {items.map((item, index) => (
            // Each item takes the direction of its own name: on an Arabic screen an English item reads left to right from the left
            // edge, with its quantity first and its options indented under it; an Arabic item stays right to left.
            <li key={index} dir="auto" className="min-w-0 break-words text-start">
              <p className="flex items-baseline gap-2 font-semibold"><span className="min-w-0 flex-1"><span className="tabular-nums" dir="ltr">{item.q}×</span> {item.n}</span>
                {item.p !== undefined && prices && priced ? <span className="shrink-0 tabular-nums">{money(item.p)}</span> : null}</p>
              {item.x ? <p className={`${onRed ? "font-bold" : "font-semibold text-amber-700"} ${large ? "text-base" : "text-xs"}`}>⚠ {t[item.x]}</p> : null}
              {item.o?.length ? (
                <ul className={`grid ps-5 ${large ? "text-base" : roomy ? "text-base" : "text-xs"}`}>
                  {item.o.map((option, at) => <li key={at} dir="auto" className="text-start"><ItemOption text={option} /></li>)}
                </ul>
              ) : null}
            </li>
          ))}
        </ul>
      ) : <p className="opacity-75">{t.none}</p>}
      {hidden > 0 && <p className={`opacity-75 ${large ? "text-base" : "text-xs"}`}>{t.more(hidden)}</p>}
      {extras && page && (
        <div className="grid gap-3 text-base">
          {order.note && <p className="border-s-4 border-current ps-3 break-words"><span className="sr-only">{t.note}: </span><span dir="auto">{order.note}</span></p>}
          {order.details && <Fact label={order.mode === "pickup" ? t.pickupTime : t.address} value={order.details} />}
          {order.building && <Fact label={t.building} value={order.building} />}
          {order.instructions && <Fact label={t.instructions} value={order.instructions} />}
          {order.offers?.length ? <OrderOffers order={order} locale={locale} /> : null}
        </div>
      )}
      {extras && !page && (
        <div className={`grid gap-1 rounded-md border border-current/25 p-2 ${large ? "text-base" : roomy ? "text-sm" : "text-xs"}`}>
          {order.details && <Fact label={order.mode === "pickup" ? t.pickupTime : t.address} value={order.details} />}
          {order.building && <Fact label={t.building} value={order.building} />}
          {order.instructions && <Fact label={t.instructions} value={order.instructions} />}
          {order.offers?.length ? <OrderOffers order={order} locale={locale} /> : null}
          {order.note && <Fact label={t.note} value={order.note} />}
        </div>
      )}
      {prices && priced && <Totals prices={prices} gifted={order.gifted} locale={locale} large={large} />}
    </div>
  );
}

function Totals({ prices, gifted, locale, large = false, western }: { western?: boolean | undefined; prices: NonNullable<PagerOrder["prices"]>; gifted?: PagerOrder["gifted"]; locale: "en" | "ar"; large?: boolean }) {
  const t = words[locale];
  const money = (minor: number) => orderMoney(minor, prices.currency, locale, western);
  return (
    <dl className={`grid grid-cols-[1fr_auto] gap-x-3 tabular-nums ${large ? "text-base" : "text-xs"}`}>
      <dt>{t.subtotal}</dt><dd>{money(prices.subtotal)}</dd>
      {prices.service ? <><dt>{t.service}</dt><dd>{money(prices.service)}</dd></> : null}
      {prices.tax ? <><dt>{t.tax}</dt><dd>{money(prices.tax)}</dd></> : null}
      {prices.delivery ? <><dt>{t.deliveryFee}</dt><dd>{money(prices.delivery)}</dd></> : null}
      {gifted ? <><dt className="min-w-0 font-semibold break-words">{t.giftLine((locale === "ar" ? gifted.ar : gifted.en) || gifted.en)}</dt><dd className="font-semibold">−{money(gifted.off)}</dd></> : null}
      <dt className={`font-bold ${large ? "text-xl" : "text-sm"}`}>{t.total}</dt><dd className={`font-bold ${large ? "text-xl" : "text-sm"}`}>{money(prices.total)}</dd>
    </dl>
  );
}

/** A priced order's bill, inside the order page's "Bill" line and the cashier's Details: each line with its price, then the totals staff charge. */
export function OrderBill({ order, locale, western }: { order: PagerOrder; locale: "en" | "ar"; /** order-money.ts orderMoney. */ western?: boolean }) {
  const prices = order.prices;
  if (!prices) return null;
  return (
    <div className="grid gap-2">
      <ul className="grid gap-1 text-sm">
        {order.items.map((item, index) => item.p === undefined ? null : (
          <li key={index} className="flex items-baseline gap-3"><span dir="auto" className="min-w-0 flex-1 break-words text-start">{item.q}× {item.n}</span>
            <span className="shrink-0 tabular-nums">{orderMoney(item.p, prices.currency, locale, western)}</span></li>
        ))}
      </ul>
      <Totals prices={prices} gifted={order.gifted} locale={locale} western={western} />
    </div>
  );
}
