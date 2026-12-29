// The open order in Making, in Ready and in Later (when it is wanted, when to start and "Start making it now"): what Confirm's stamp did (with Undo, the WhatsApp message, the retry), then Ready,
// or once ready what reached the customer and "Picked up", with "Details" and "Cancel order" as text. The stamp steps are the
// order card's (order-card-state.ts, order-card-parts.tsx), Ready and Cancel are order-made.tsx. While its Confirm is still
// held or on its way, it only says so.
import { useEffect, useState } from "react";
import { Button, buttonVariants } from "@/apps/shared/components/ui/button";
import { cn } from "@/apps/shared/utils";
import { whatsappLink } from "../../guest-card-share";
import { useOrderCard, stampFields, type StampFields } from "../../order-card-state";
import { asksNumber, GroupStamps, LoyaltyNumberForm, OrderWarnings, StampResult, StampRetry } from "../../order-card-parts";
import { orderStampKey, readConfirm } from "../../order-stamp";
import { CancelStep, ReadyStep, readyMessage, readyText } from "../../order-made";
import { MADE_FOR_MS } from "../../pager-order";
import { customerWords } from "../../order-words";
import { startBooked } from "../../../later/store";
import { dueLine, laterWords, startsText } from "../../../later/words";
import { closeEntry } from "./new-order";
import { Details, DetailsToggle, headingId, Items, OrderHead, textButton } from "./open-parts";
import { followCheck, orderRequests, type Place } from "./requests";
import { record, sessionState, type OrderRecord } from "./session";
import { madeFrom, overdue, type Entry, type Tab } from "./tabs";
import { dueText, readySince, sinceText, type Locale } from "./words";

/** The stamp steps as they were left on this order, or as Confirm's answer starts them. */
function restored(kept: OrderRecord | undefined, id: string, ar: boolean, pageTitle: string): Partial<StampFields> | undefined {
  if (kept?.fields) return kept.fields;
  if (!kept) return undefined;
  const { stamp, gift } = readConfirm(kept.reply, ar, pageTitle);
  return { confirmed: Boolean(stamp), ...(gift ? { gift } : {}), guestPhone: kept.phone, group: kept.group, stampKey: orderStampKey(id), ...(stamp ? stampFields(stamp, kept.group) : {}) };
}

type Props = { entry: Entry; again: number; tab: Exclude<Tab, "new">; place: Place; now: number; onAnswered: () => void };

export function MadeOrder({ entry, again, tab, place, now, onAnswered }: Props) {
  const at = headingId(entry.key);
  const locale: Locale = place.ar ? "ar" : "en";
  if (entry.hold === "held" || entry.hold === "sending") {
    return (
      <article aria-labelledby={at} data-testid="open-order" data-order-key={entry.key} className="nx-open grid gap-3 py-2">
        <OrderHead order={entry.order} title={entry.title} locale={locale} at={at} />
        {entry.order && <Items order={entry.order} locale={locale} money={false} base={place.base} />}
        <p role="status" className="text-sm text-muted-foreground">{place.ar ? "لم يُرسل التأكيد بعد." : "The confirm is not sent yet."}</p>
      </article>
    );
  }
  return <SentOrder entry={entry} again={again} tab={tab} place={place} now={now} onAnswered={onAnswered} />;
}

function SentOrder({ entry, again, tab, place, now, onAnswered }: Props) {
  const { ar, base, pageTitle } = place, locale: Locale = ar ? "ar" : "en";
  const order = entry.order, at = headingId(entry.key);
  const [details, setDetails] = useState(false);
  // the number form is folded until asked for, so a made order reads as what to do next
  const [adding, setAdding] = useState(false);
  const requests = order ? orderRequests(place, entry) : null;
  const kept = sessionState().records.get(entry.key);
  const card = useOrderCard({ ar, order, opened: order, resetKey: entry.key, checkKey: `${entry.key} ${entry.linked ? again : ""}`, onStamp: requests?.onStamp, onStep: requests?.onStep,
    made: requests?.made, lateUrl: base, restore: order?.id ? restored(kept, order.id, ar, pageTitle) : undefined });
  useEffect(() => { if (order) record(entry.key, order, { fields: card.fields, reply: undefined }); }, [JSON.stringify(card.fields)]);
  useEffect(() => { if (card.now && card.now.state !== "waiting") followCheck(entry, card.now); }, [card.now]);
  if (!order) return null;

  const past = overdue(entry, now);
  const readyAt = entry.marks.readyAt, gotAt = entry.marks.gotAt, booked = entry.booked;
  const told = kept?.ready && !("error" in kept.ready) ? kept.ready : null;
  const reached = Boolean(told && (told.open || told.told));
  const chat = tab === "ready" && !gotAt && !reached && order.phone ? whatsappLink(order.phone, readyMessage(ar, order)) : null;
  // on this page "confirmed" goes without saying; only another phone's name or a cancel is worth a line
  const status = card.cancelled || card.already ? card.status : "";
  // the Worker counts a booked order's day from when it was due
  const within = order.id && Date.now() - Math.max(order.receivedAt, booked?.due ?? 0) < MADE_FOR_MS;
  return (
    <article aria-labelledby={at} data-testid="open-order" data-order-key={entry.key} className="nx-open grid gap-3 py-2">
      <OrderHead order={order} title={entry.title} locale={locale} at={at}>
        {tab === "later" ? null : tab === "ready" ? <span>{gotAt ? (ar ? "تم الاستلام" : "Received") : readySince(readyAt ?? entry.at, now, ar)}</span>
          : past !== null ? <span className={past > 0 ? "font-semibold text-destructive" : ""}>{dueText(past, ar)}</span>
            : <span>{sinceText(madeFrom(entry) ?? entry.at, now, ar)}</span>}
      </OrderHead>
      {booked && !gotAt && <p className="-mt-1 grid gap-0.5"><span className="text-base font-semibold">{dueLine(booked.due, now, locale)}</span>
        {tab === "later" && <span className="text-sm text-muted-foreground">{startsText(booked.start, now, locale)}</span>}</p>}
      <Items order={order} locale={locale} money={details} base={base} />
      <OrderWarnings order={order} ar={ar} gift={card.gift} />
      {status && <p role="status" className="rounded-md bg-muted p-2 text-sm font-medium">{customerWords(status)}</p>}
      {tab === "later" ? <>
        <StampRetry card={card} cashier />
        <StartNow entry={entry} ar={ar} onStarted={onAnswered} />
      </> : tab === "making" ? <>
        <StampRetry card={card} cashier />
        {requests && order.id && within && <ReadyStep key={order.id} ar={ar} order={order} ready={requests.made.ready} cashier />}
      </> : <>
        <p role="status" className="text-base font-medium">
          {gotAt ? (ar ? "استلم العميل الطلب." : "The customer has it.") : told ? customerWords(readyText(told, ar, order))
            : ar ? "لم يُستلم بعد." : "Not picked up yet."}
        </p>
        {chat && <a className={cn(buttonVariants({ size: "touch-lg", variant: "outline", className: "w-full text-base" }))} href={chat} target="_blank" rel="noreferrer">
          {ar ? "إرسال \"طلبك جاهز\" على واتساب" : "Send \"your order is ready\" on WhatsApp"}</a>}
        <Button type="button" size="touch-lg" className="w-full text-base" data-testid="picked-up" onClick={() => { closeEntry(entry); onAnswered(); }}>{ar ? "تم الاستلام" : "Picked up"}</Button>
      </>}
      {tab === "ready" && <StampRetry card={card} cashier />}
      <GroupStamps card={card} cashier />
      {adding || card.guestPhone || card.stampError || card.undone ? <LoyaltyNumberForm card={card} cashier made />
        : asksNumber(card) && <Button type="button" variant="link" size="touch" className={`${textButton} justify-self-start`} data-testid="add-loyalty-stamp" onClick={() => setAdding(true)}>
          {ar ? "إضافة ختم ولاء" : "Add a loyalty stamp"}</Button>}
      <StampResult card={card} cashier />
      <div className="flex flex-wrap items-start justify-between gap-2">
        <DetailsToggle ar={ar} open={details} onToggle={() => setDetails((value) => !value)} />
        {requests && within && <CancelStep ar={ar} order={order} cancel={requests.made.cancel} cashier
          onCancelled={() => { card.cancelledNow(); onAnswered(); }} />}
      </div>
      {details && <Details order={order} ar={ar} />}
    </article>
  );
}

/** Starting a booked order before its time; its reminder has the same button (../../../later/start-cards.tsx). */
function StartNow({ entry, ar, onStarted }: { entry: Entry; ar: boolean; onStarted: () => void }) {
  const t = laterWords(ar);
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const press = async () => {
    if (busy || !entry.id) return;
    setBusy(true); setError(null);
    const problem = await startBooked(entry.id);
    setBusy(false); setError(problem);
    if (!problem) onStarted();
  };
  return <div className="grid gap-1.5">
    {error && <p role="alert" className="text-sm font-medium text-destructive">{error === "order_not_booked" ? t.gone : t.notSaved}</p>}
    <Button type="button" variant="outline" size="touch-lg" className="w-full text-base" disabled={busy} data-testid="start-now" onClick={() => void press()}>{t.startNow}</Button>
  </div>;
}
