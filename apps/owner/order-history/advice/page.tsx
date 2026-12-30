// Owns the "What to do" page under Sales (docs/specs/ui-refactor/SALES_SCREEN.md): one read of the full orders when it is
// opened, the suggestions with the biggest amount open and the others one line each, so there is no long scroll, and the lists
// their buttons open: the orders never confirmed, the people to message one at a time on WhatsApp, what sells at the busy
// time and what does not sell. Nothing sends or changes by itself.
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { LoadingState } from "@/apps/shared/data-state";
import { ownerGet } from "../../api";
import { whatsappLink } from "../../screens/guest-card-share";
import type { OfferStart } from "../../screens/live-editor/editors/offer-start";
import type { SalesData } from "../sales";
import { planRefused } from "../server";
import { Chip, TONE_DOT, TONE_TEXT } from "../change";
import { FeatureLock, ProLock } from "../../plan-features";
import { Line } from "../sales-charts";
import { hour, longDate, salesCopy, type Locale } from "../sales-copy";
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

/** `locked`: the plan has the advice but not its two lists of guests, which then come empty and are never "nobody". */
type Answer = AdviceAnswer & { locked?: { guests: { requiredTier: number } } };
const GUEST_LISTS: readonly string[] = ["stopped", "once"];

/** This many show before "more": the open one and three lines. */
const SHOWN = 4;
const DAY_MS = 86_400_000;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

export default function AdvicePage({ businessId, pageId, locale, data, currency, view, onOpen, onOffers, onItem, onPhones }: Props) {
  const t = adviceCopy[locale];
  const [advice, setAdvice] = useState<Answer | null>(null);
  const [failed, setFailed] = useState<"" | "read" | "plan">("");
  const [skipped, setSkipped] = useState(() => skippedPhones(pageId));
  const [showAll, setShowAll] = useState(false);
  // the one opened suggestion; undefined: the first one, as the page opens
  const [chosen, setChosen] = useState<string | null | undefined>(undefined);
  const read = useCallback(() => {
    let live = true;
    setFailed(""); setAdvice(null);
    ownerGet<Answer>(businessId, pageId, "/pager/sales/advice").then((next) => { if (live) setAdvice(next); }, (error) => { if (live) setFailed(planRefused(error) ? "plan" : "read"); });
    return () => { live = false; };
  }, [businessId, pageId]);
  useEffect(() => read(), [read]);
  const skip = (phones: Set<string>) => { setSkipped(phones); keepSkipped(pageId, phones); };

  if (failed === "plan") return <ProLock feature="fullSales" locale={locale} />;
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
  const guestsTier = advice.locked?.guests.requiredTier;
  if (guestsTier && (view === "message" || view === "once")) return <FeatureLock feature="guestAdvice" tier={guestsTier} locale={locale} />;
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
  const { list, later: coming } = suggest({ advice, data, currency, locale, age, itemName, skipped });
  // a guest list the plan does not have is not on its way either
  const later = guestsTier ? coming.filter((each) => !GUEST_LISTS.includes(each.id)) : coming;
  const go = (card: Advice) => card.go === "offers" ? onOffers(card.start) : card.go === "item" ? onItem(card.key)
    : card.go === "phones" ? onPhones() : onOpen(card.go);
  const openId = chosen === undefined ? list[0]?.id ?? null : chosen;
  const draw = (card: Advice, first: boolean) => {
    const open = card.id === openId;
    const amount = card.amount > 0 ? money(card.sign < 0 ? -card.amount : card.amount, currency, locale, card.sign !== 0) : "";
    const body = (
      <>
        <p className="mt-2"><Chip tone={card.tone}>{t.toneName[card.tone]}</Chip></p>
        <p className="mt-2">{card.line}</p>
        <p className="mt-1 font-semibold">{card.tip}</p>
        <Button type="button" className="mt-3 h-auto min-h-11 w-full whitespace-normal py-2" onClick={() => go(card)}>{card.button}</Button>
      </>
    );
    // the most valuable one, open: its amount large and no line above it
    if (open && first) return (
      <div key={card.id} className="border-b pb-4 last:border-b-0" data-advice={card.id}>
        {amount && <p className={`text-3xl font-semibold tracking-tight tabular-nums ${TONE_TEXT[card.tone]}`}><bdi>{amount}</bdi>
          <span className="ms-2 text-sm font-normal text-muted-foreground">{card.unit}</span></p>}
        {body}
      </div>
    );
    return (
      <div key={card.id} className="border-b last:border-b-0" data-advice={card.id}>
        <button type="button" aria-expanded={open} className="flex min-h-12 w-full items-center gap-3 py-1 text-start" onClick={() => setChosen(open ? null : card.id)}>
          <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${TONE_DOT[card.tone]}`} />
          <span className="min-w-0 flex-1"><span className="block text-sm font-semibold leading-snug">{card.title}</span>
            {card.unit && <span className="block text-xs text-muted-foreground">{card.unit}</span>}</span>
          {amount && <span className={`text-sm font-semibold whitespace-nowrap tabular-nums ${TONE_TEXT[card.tone]}`}><bdi>{amount}</bdi></span>}
          <span aria-hidden="true" className={open ? "rotate-90 text-muted-foreground rtl:-rotate-90" : "text-muted-foreground"}>›</span>
        </button>
        {open && <div className="pb-4">{body}</div>}
      </div>
    );
  };
  // With nothing to do yet, what is coming is the page; otherwise it waits behind "more" with the rest.
  const hidden = list.length ? Math.max(0, list.length - SHOWN) + later.length : 0;
  const waits = later.length > 0 && (!list.length || showAll) && (
    <ul>{later.map((each) => <li key={each.id} className="flex justify-between gap-3 border-b py-4" data-advice={each.id}>
      <span className="font-semibold">{each.title}</span><span className="text-muted-foreground">{each.when}</span></li>)}</ul>
  );
  return (
    <>
      {unread}
      {!list.length && <p className="py-2 text-sm text-muted-foreground">{later.length ? t.early : t.nothing}</p>}
      {(showAll ? list : list.slice(0, SHOWN)).map((card, index) => draw(card, index === 0))}
      {waits}
      {hidden > 0 && <Button type="button" variant="ghost" className="min-h-11 w-full" aria-expanded={showAll}
        // showing all closes the open one to a line, so the lines fit one screen; showing fewer opens the first again
        onClick={() => { setShowAll(!showAll); setChosen(showAll ? undefined : null); }}>{showAll ? t.less : t.more(hidden)}</Button>}
      {guestsTier && (
        <div className="mt-4 border-t" data-advice-locked>
          <ul>{[t.stoppedTitle, t.onceTitle].map((name) => <Line key={name} name={name} value={<span className="text-sm">{salesCopy[locale].tier(guestsTier)}</span>} />)}</ul>
          <p className="mt-2 text-sm text-muted-foreground">{salesCopy[locale].ask}</p>
        </div>
      )}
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
