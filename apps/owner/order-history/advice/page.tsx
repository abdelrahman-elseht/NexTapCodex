// Owns the "What to do" page under Sales (docs/specs/ui-refactor/SALES_SCREEN.md): one read of the full orders when it is
// opened, the suggestions drawn one under the other with the biggest amounts first and the rest under "More", and the lists
// their buttons open: the orders never confirmed, the people to message one at a time on WhatsApp, what sells at the busy
// time and what does not sell. Nothing sends or changes by itself.
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { LoadingState } from "@/apps/shared/data-state";
import { ownerGet } from "../../api";
import { whatsappLink } from "../../screens/guest-card-share";
import type { OfferStart } from "../../screens/live-editor/editors/offer-start";
import type { SalesData } from "../sales";
import { Line } from "../sales-charts";
import { hour, longDate, type Locale } from "../sales-copy";
import { money } from "../sales-money";
import { comingBusy } from "./busy";
import { adviceCopy } from "./copy";
import { suggest } from "./index";
import { keepMessage, keepSent, keepSkipped, keptMessage, sentDays, skippedPhones } from "./kept";
import type { Advice, AdviceAnswer, OnceGuest } from "./types";
import { unsoldNames } from "./unsold";

export type AdviceView = "" | "orders" | "message" | "once" | "busy" | "unsold";
export const ADVICE_VIEWS: readonly AdviceView[] = ["orders", "message", "once", "busy", "unsold"];
type Props = { businessId: string; pageId: string; locale: Locale; data: SalesData; currency: string; view: AdviceView;
  onOpen: (view: AdviceView) => void; onOffers: (start: OfferStart) => void; onItem: (key: string) => void; onPhones: () => void };

const DAY_MS = 86_400_000;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

export default function AdvicePage({ businessId, pageId, locale, data, currency, view, onOpen, onOffers, onItem, onPhones }: Props) {
  const t = adviceCopy[locale];
  const [advice, setAdvice] = useState<AdviceAnswer | null>(null);
  const [failed, setFailed] = useState(false);
  const [skipped, setSkipped] = useState(() => skippedPhones(pageId));
  const [showMore, setShowMore] = useState(false);
  const read = useCallback(() => {
    let live = true;
    setFailed(false); setAdvice(null);
    ownerGet<AdviceAnswer>(businessId, pageId, "/pager/sales/advice").then((next) => { if (live) setAdvice(next); }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [businessId, pageId]);
  useEffect(() => read(), [read]);
  const skip = (phones: Set<string>) => { setSkipped(phones); keepSkipped(pageId, phones); };

  if (failed) return (
    <div role="alert" className="grid justify-items-start gap-2">
      <p className="text-sm text-destructive">{t.failed}</p>
      <Button type="button" variant="outline" onClick={() => void read()}>{t.retry}</Button>
    </div>
  );
  if (!advice) return <LoadingState />;

  const menu = new Map(data.menu.map(([id, , ar]) => [id, ar]));
  const itemName = (item: { id?: string | undefined; name: string }) => locale === "ar" && item.id ? menu.get(item.id) ?? item.name : item.name;
  const unread = advice.failed && <p role="alert" className="mb-3 text-sm text-destructive">{t.daysMissing(advice.failed.map((day) => longDate(day, locale)).join(locale === "ar" ? "، " : ", "))}</p>;

  if (view === "orders") return (
    <>
      {unread}
      {advice.waiting.orders > advice.waiting.list.length && <p className="mb-2 text-sm text-muted-foreground">{t.showing(advice.waiting.list.length, advice.waiting.orders)}</p>}
      <ul>
        {advice.waiting.list.map((order) => (
          <Line key={`${order.day} ${order.id}`} name={`${longDate(order.day, locale)} · ${hour(order.hour, locale)}`}
            under={<>{order.mode === "delivery" ? t.delivery : order.mode === "pickup" ? t.pickup : order.table ? t.table(order.table) : ""}
              <span className="block" dir="auto">{order.items.map(([name, quantity, id]) => `${quantity}× ${itemName({ id, name })}`).join(locale === "ar" ? "، " : ", ")}</span></>}
            value={order.total === undefined ? "" : money(order.total, order.currency ?? currency, locale)} />
        ))}
      </ul>
    </>
  );
  if (view === "message" || view === "once") return <>{unread}<Messages key={view} pageId={pageId} locale={locale} today={data.today}
    people={view === "once" ? advice.once.list : advice.stopped} skipped={skipped} onSkip={skip} /></>;
  if (view === "busy") {
    const found = comingBusy(data);
    if (!found) return <p className="py-2 text-sm text-muted-foreground">{t.nothing}</p>;
    return (
      <>
        <p className="mb-2 text-sm text-muted-foreground">{t.busyWhen(found.weekday, hour(found.from, locale), hour(found.from + 2, locale))}</p>
        <ul>{found.items.map((item) => <Line key={item.id ?? item.name} name={itemName(item)} value={`${item.quantity} ×`} />)}</ul>
      </>
    );
  }
  if (view === "unsold") return (
    <>
      <p className="mb-2 text-sm text-muted-foreground">{t.unsoldNote}</p>
      <ul>{unsoldNames(data, locale).map((name, at) => <Line key={`${at} ${name}`} name={name} />)}</ul>
    </>
  );

  const age = data.since ? Math.max(0, daysBetween(data.since, data.today)) : 0;
  const { above, todo, more, later } = suggest({ advice, data, currency, locale, age, itemName, skipped });
  const open = (card: Advice) => card.go === "offers" ? onOffers(card.start) : card.go === "item" ? onItem(card.key)
    : card.go === "phones" ? onPhones() : onOpen(card.go);
  const draw = (card: Advice, main: boolean) => (
    <div key={card.id} className="border-b py-4 last:border-b-0" data-advice={card.id}>
      {card.amount > 0 && <p className="text-3xl font-semibold tracking-tight tabular-nums">{money(card.amount, currency, locale)}
        <span className="ms-2 text-sm font-normal text-muted-foreground">{card.unit}</span></p>}
      <p className="mt-1">{card.line}</p>
      <Button type="button" className="mt-3 h-auto min-h-11 w-full whitespace-normal py-2" variant={main ? "default" : "secondary"} onClick={() => open(card)}>{card.button}</Button>
    </div>
  );
  // With nothing to do yet, what is coming is the page; otherwise it waits under "More" with the rest.
  const hidden = todo.length ? more.length + later.length : more.length;
  const waits = later.length > 0 && (!todo.length || showMore) && (
    <ul>{later.map((each) => <li key={each.id} className="flex justify-between gap-3 border-b py-4" data-advice={each.id}>
      <span className="font-semibold">{each.title}</span><span className="text-muted-foreground">{each.when}</span></li>)}</ul>
  );
  return (
    <>
      {unread}
      {above.map((card) => (
        <button key={card.id} type="button" data-advice={card.id} className="mb-1 flex min-h-12 w-full items-center justify-between gap-3 rounded-lg bg-muted px-3 py-2 text-start text-sm" onClick={() => open(card)}>
          <span>{card.line}</span><span aria-hidden="true" className="text-muted-foreground rtl:-scale-x-100">›</span>
        </button>
      ))}
      {!todo.length && !more.length && !above.length && <p className="py-2 text-sm text-muted-foreground">{later.length ? t.early : t.nothing}</p>}
      {todo.map((card, index) => draw(card, index === 0))}
      {showMore && more.map((card) => draw(card, false))}
      {waits}
      {hidden > 0 && <Button type="button" variant="ghost" className="min-h-11 w-full" aria-expanded={showMore} onClick={() => setShowMore(!showMore)}>{showMore ? t.less : t.more(hidden)}</Button>}
    </>
  );
}

/** People who stopped or ordered once, each with a WhatsApp chat that has the owner's words typed in. The owner presses send. */
function Messages({ pageId, locale, today, people, skipped, onSkip }: {
  pageId: string; locale: Locale; today: string; people: OnceGuest[]; skipped: Set<string>; onSkip: (phones: Set<string>) => void;
}) {
  const t = adviceCopy[locale];
  const [message, setMessage] = useState(() => keptMessage(pageId) ?? t.defaultMessage);
  const [sent, setSent] = useState(() => sentDays(pageId));
  const list = people.filter((person) => !skipped.has(person.phone));
  const opened = (phone: string) => { const next = { ...sent, [phone]: today }; setSent(next); keepSent(pageId, next); };
  return (
    <>
      <label className="mb-1 block text-sm text-muted-foreground" htmlFor="advice-message">{t.yourMessage}</label>
      <textarea id="advice-message" className="w-full rounded-lg border bg-background p-3 text-base" rows={3} maxLength={500} dir="auto" value={message}
        onChange={(event) => { setMessage(event.target.value); keepMessage(pageId, event.target.value); }} />
      {!list.length && <p className="py-4 text-sm text-muted-foreground">{t.noOne}</p>}
      <ul>
        {list.map((person) => {
          const link = whatsappLink(person.phone, message);
          // a message opened since their last order is not offered again
          const done = (sent[person.phone] ?? "") > person.lastDay;
          return (
            <li key={person.phone} className="flex items-center justify-between gap-3 border-b py-3">
              <div className="min-w-0">
                <p className="font-semibold">{person.name ? <bdi>{person.name}</bdi> : <bdi dir="ltr">{person.phone}</bdi>}</p>
                <p className="text-sm text-muted-foreground">{t.lastOrder(daysBetween(person.lastDay, today))}</p>
                <button type="button" className="min-h-11 text-sm text-muted-foreground underline" onClick={() => onSkip(new Set([...skipped, person.phone]))}>{t.skip}</button>
              </div>
              {done ? <span className="whitespace-nowrap text-sm text-muted-foreground">✓ {t.sent}</span>
                : link ? <Button className="h-11 whitespace-nowrap" nativeButton={false} render={<a href={link} target="_blank" rel="noreferrer" />} onClick={() => opened(person.phone)}>{t.send}</Button>
                  : <span dir="ltr" className="text-sm">{person.phone}</span>}
            </li>
          );
        })}
      </ul>
      {skipped.size > 0 && <p className="pt-3 text-sm text-muted-foreground">{t.skipped(skipped.size)}{" "}
        <button type="button" className="min-h-11 underline" onClick={() => onSkip(new Set())}>{t.showAgain}</button></p>}
      <p className="pt-3 text-sm text-muted-foreground">{t.oneAtATime}</p>
    </>
  );
}
