// The customer of the open order: a delivery's or pickup's details above its items, each copied by a tap, and WhatsApp and
// Call under its total. A table order has none of these: its number is in Details.
import { buttonVariants } from "@/apps/shared/components/ui/button";
import { callLink, whatsappLink } from "../../guest-card-share";
import { orderLineWords } from "../../order-lines";
import type { PagerOrder } from "../../pager-order";
import { CopyField } from "./copy";
import type { Locale } from "./words";

/** Short details share a row; a long one wraps on its own, so an address is never cut. */
export function ContactDetails({ order, locale }: { order: PagerOrder; locale: Locale }) {
  const ar = locale === "ar", t = orderLineWords(locale);
  const field = (testid: string, name: string, text: string | undefined) => text ? <CopyField key={testid} ar={ar} name={name} text={text} testid={testid} /> : null;
  const rows = [
    [field("copy-name", ar ? "الاسم" : "Name", order.name), field("copy-phone", ar ? "رقم الهاتف" : "Phone", order.phone)],
    [field("copy-address", order.mode === "pickup" ? t.pickupTime : t.address, order.details), field("copy-building", t.building, order.building)],
    [field("copy-instructions", t.instructions, order.instructions)],
  ].filter((row) => row.some(Boolean));
  if (!order.mode || !rows.length) return null;
  return <div data-testid="contact-details" data-help="tour.order.contact" className="grid min-w-0 rounded-xl bg-muted py-1">{rows.map((row, at) => <div key={at} className="flex min-w-0 flex-wrap">{row}</div>)}</div>;
}

/** `chat` false: "send 'your order is ready'" on screen already opens WhatsApp. `number`: where the details above do not show it. */
export function Reach({ order, ar, chat = true, number = false }: { order: PagerOrder; ar: boolean; chat?: boolean; number?: boolean }) {
  if (!order.phone) return null;
  const whatsapp = chat ? whatsappLink(order.phone) : null, call = callLink(order.phone);
  if (!number && !whatsapp && !call) return null;
  const link = buttonVariants({ size: "touch", variant: "secondary", className: "px-3.5" });
  return (
    <div className="flex items-center gap-2 text-sm" data-testid="customer-number" data-help="tour.order.reach">
      <p className="min-w-0 flex-1">{number ? <><span className="font-semibold">{ar ? "رقم العميل: " : "Customer's number: "}</span><span dir="ltr" className="inline-block">{order.phone}</span></>
        : <span className="text-muted-foreground">{ar ? "تواصل مع العميل" : "Contact the customer"}</span>}</p>
      {whatsapp && <a className={link} href={whatsapp} target="_blank" rel="noreferrer">{ar ? "واتساب" : "WhatsApp"}</a>}
      {call && <a className={link} href={call}>{ar ? "اتصال" : "Call"}</a>}
    </div>
  );
}
