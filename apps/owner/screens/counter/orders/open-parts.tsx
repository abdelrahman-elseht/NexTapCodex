// What the open order of every tab shows the same way: its heading (the place and name, with a button that copies them for the
// café's own system, then the time or lateness), and the "Details" that stay folded: when it came, the customer's stamps, the bill and a
// table order's number. Also the mark of an order the customer says they have, for the rows too. Items and money are
// items.tsx, the customer contact.tsx.
import type { ReactNode } from "react";
import { Check, CircleCheck } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { CardLine, OrderBill, OrderOffers, orderHeading } from "../../order-lines";
import type { PagerOrder } from "../../pager-order";
import { cashierLines, useWholeOrder } from "../../whole-order";
import { Reach } from "./contact";
import { CopyButton, pasteWords, useCopy } from "./copy";
import { posNote } from "./copy-text";
import { clock, pickedUpMark, type Locale } from "./words";

export const headingId = (key: string) => `order-${key.replace(/[^\w-]/g, "")}`;

export function OrderHead({ order, title, locale, at, due, mark, children }: { order: PagerOrder | null; /** For an order with no lines. */ title: string; locale: Locale; at: string;
  /** When a booked order is wanted. */ due?: ReactNode; /** Beside the time: "Late". */ mark?: ReactNode; /** The time line: for a few seconds after a copy it says what was copied and where to paste it. */ children?: ReactNode }) {
  const ar = locale === "ar", copying = useCopy(true), [before, after] = pasteWords(ar);
  const note = order && posNote(order, locale);
  return (
    <div className="min-w-0">
      <div className="flex items-start gap-2.5">
        <h2 id={at} tabIndex={-1} data-order-heading className="min-w-0 flex-1 pt-1.5 text-2xl leading-8 font-bold break-words outline-none">{order ? orderHeading(order, locale) : title}</h2>
        {note && <CopyButton ar={ar} name={ar ? "بيانات الطلب" : "the order's details"} text={note} testid="copy-heading" copying={copying} />}
      </div>
      {due}
      {(children || mark || copying.said === "copied") && <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        {mark}{copying.said === "copied" ? <span className="flex min-w-0 items-start gap-1.5 text-success-foreground" aria-hidden="true"><Check className="mt-0.75 size-3.5 shrink-0" /><span className="min-w-0 break-words">{before}<bdi>{note}</bdi>{after}</span></span> : children}</div>}
    </div>
  );
}

/** A green check with the words, so it is never colour alone. */
export function PickedUp({ locale }: { locale: Locale }) {
  return (
    <span className="flex items-center gap-1.5 font-semibold text-success-foreground">
      <CircleCheck aria-hidden="true" className="size-5 shrink-0 text-success" />{pickedUpMark[locale]}
    </span>
  );
}

/** The plain text buttons under the main one. */
export const textButton = "px-0 text-base text-muted-foreground";
/** The one black button of each state. */
export const mainButton = "h-auto min-h-14 w-full py-3 text-lg whitespace-normal";

export function DetailsToggle({ ar, open, onToggle }: { ar: boolean; open: boolean; onToggle: () => void }) {
  return <Button type="button" variant="link" size="touch" className={textButton} aria-expanded={open} data-testid="order-details" onClick={onToggle}>{ar ? "التفاصيل" : "Details"}</Button>;
}

/** `chat`: see contact.tsx Reach. */
export function Details({ order, ar, base, chat }: { order: PagerOrder; ar: boolean; base: string; chat?: boolean }) {
  const locale: Locale = ar ? "ar" : "en", whole = useWholeOrder(order, cashierLines(base));
  return (
    <div className="grid gap-2 border-t pt-3 text-sm">
      {order.receivedAt > 0 && <p className="text-muted-foreground">{ar ? `وصل الساعة ${clock(order.receivedAt, ar)}` : `Received at ${clock(order.receivedAt, ar)}`}</p>}
      {order.card && <CardLine card={order.card} locale={locale} />}
      {order.prices && <>
        <OrderBill order={whole} locale={locale} western />
        {order.offers?.length ? <OrderOffers order={order} locale={locale} western /> : null}
      </>}
      {!order.mode && <Reach order={order} ar={ar} chat={chat !== false} number />}
    </div>
  );
}
