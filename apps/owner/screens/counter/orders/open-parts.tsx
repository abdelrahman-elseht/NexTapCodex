// What the open order of every tab shows the same way: its heading (the place and name, with the time or lateness at the
// other end), its items, the number of a delivery or pickup with WhatsApp and Call, and the "Details" that stay folded: when it
// came, the money and a table order's number. Also the mark of an order the customer says they have, for the rows too.
import type { ReactNode } from "react";
import { CircleCheck } from "lucide-react";
import { Button, buttonVariants } from "@/apps/shared/components/ui/button";
import { cn } from "@/apps/shared/utils";
import { callLink, whatsappLink } from "../../guest-card-share";
import { OrderLines, orderHeading } from "../../order-lines";
import type { PagerOrder } from "../../pager-order";
import { cashierLines, useWholeOrder } from "../../whole-order";
import { clock, pickedUpMark, type Locale } from "./words";

export const headingId = (key: string) => `order-${key.replace(/[^\w-]/g, "")}`;

export function OrderHead({ order, title, locale, at, children }: { order: PagerOrder | null; /** For an order with no lines. */ title: string; locale: Locale; at: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <h2 id={at} tabIndex={-1} data-order-heading className="min-w-0 text-2xl font-bold break-words outline-none">{order ? orderHeading(order, locale) : title}</h2>
      <div className="ms-auto flex items-center gap-2 text-sm text-muted-foreground">{children}</div>
    </div>
  );
}

/** The items; a delivery or pickup shows its number too, as staff need it to reach the customer. A table's is in Details.
 * `base`: the cashier phone's address, to read the rest of an order too big for its notification. */
export function Items({ order, locale, money, base }: { order: PagerOrder; locale: Locale; money: boolean; base: string }) {
  const lines = useWholeOrder(order, cashierLines(base));
  return <>
    <OrderLines order={lines} locale={locale} roomy money={money} />
    {order.mode && <CustomerNumber order={order} ar={locale === "ar"} />}
  </>;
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

export function DetailsToggle({ ar, open, onToggle }: { ar: boolean; open: boolean; onToggle: () => void }) {
  return <Button type="button" variant="link" size="touch" className={textButton} aria-expanded={open} data-testid="order-details" onClick={onToggle}>{ar ? "التفاصيل" : "Details"}</Button>;
}

/** The customer's number with WhatsApp and Call. */
export function CustomerNumber({ order, ar }: { order: PagerOrder; ar: boolean }) {
  if (!order.phone) return null;
  const chat = whatsappLink(order.phone), call = callLink(order.phone);
  const link = cn(buttonVariants({ size: "touch", variant: "outline" }), "flex-1");
  return (
    <div className="grid gap-2 text-sm" data-testid="customer-number">
      <p><span className="font-semibold">{ar ? "رقم العميل: " : "Customer's number: "}</span><span dir="ltr">{order.phone}</span></p>
      <div className="flex gap-2">
        {chat && <a className={link} href={chat} target="_blank" rel="noreferrer">{ar ? "واتساب" : "WhatsApp"}</a>}
        {call && <a className={link} href={call}>{ar ? "اتصال" : "Call"}</a>}
      </div>
    </div>
  );
}

export function Details({ order, ar }: { order: PagerOrder; ar: boolean }) {
  return (
    <div className="grid gap-2 border-t pt-3 text-sm">
      {order.receivedAt > 0 && <p className="text-muted-foreground">{ar ? `وصل الساعة ${clock(order.receivedAt, ar)}` : `Received at ${clock(order.receivedAt, ar)}`}</p>}
      {!order.mode && <CustomerNumber order={order} ar={ar} />}
    </div>
  );
}
