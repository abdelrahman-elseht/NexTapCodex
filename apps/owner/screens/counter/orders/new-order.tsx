// The open order in New: a delivery's or pickup's details, its items, what needs a person before Confirm (warnings, group
// cards, the loyalty number), the gift, discount and total, one main button, and "Details" and "Ignore" as text. Confirm and Ignore are held for Undo (answers.ts). The same rules as the
// owner's order card (order-card-state.ts, order-steps.ts); as it opens it asks the Worker whether another phone answered.
import { useEffect, useRef, useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { LateBadge } from "../../../counter-ring/late-badge";
import { isLate } from "../../../counter-ring/late";
import { forgetOrder } from "../../../counter-ring/store";
import { markKeptClosed } from "../../../order-history/store";
import { useGiftedOrder } from "../../../order-gift/store";
import { useOrderCard } from "../../order-card-state";
import { GroupStamps, LoyaltyNumberForm, OrderWarnings } from "../../order-card-parts";
import { friendsText } from "../../order-stamp";
import { customerWords } from "../../order-words";
import { answerOrder, answers } from "./answers";
import { GiftPanel } from "./gift-panel";
import { mainButton } from "./main-button";
import { ContactDetails, Reach } from "./contact";
import { Items, OrderTotals } from "./items";
import { Details, DetailsToggle, headingId, OrderHead, textButton } from "./open-parts";
import { dueLine, startsText } from "../../../later/words";
import { followCheck, orderRequests, type Place } from "./requests";
import { record, sessionState } from "./session";
import type { Entry } from "./tabs";
import { cancelledText, masked, problemText, sinceText, type Locale } from "./words";

/** A second tap of a double tap would land on the next order's button. */
const SETTLE_MS = 300;
/** After the open order left with no press here (orders-page.tsx), a press meant for it may still be on its way. */
const MOVED_MS = 1000;

/** Takes a row out of New that needs no answer: a cancelled order, a test ring, one opened again from its link. */
export function closeEntry(entry: Entry): void {
  if (entry.tag && !entry.id) forgetOrder(entry.tag);
  if (entry.order) record(entry.key, entry.order, { marks: { closedAt: Date.now() } });
  if (entry.id) void markKeptClosed(entry.id).catch(() => undefined);
}

export function NewOrder({ entry, moved, again, place, now, lateMinutes, onAnswered }: { entry: Entry; /** It took the place of an order that left by itself. */ moved: boolean; again: number; place: Place; now: number; lateMinutes: number; onAnswered: () => void }) {
  const { ar, base } = place, locale: Locale = ar ? "ar" : "en";
  const order = entry.order, at = headingId(entry.key);
  const [details, setDetails] = useState(false);
  const opened = useRef(Date.now());
  const requests = order ? orderRequests(place, entry) : null;
  // what staff typed and counted for this order stays while other pages and orders are looked at
  const draft = sessionState().records.get(entry.key);
  const card = useOrderCard({ ar, order, opened: order, resetKey: entry.key, checkKey: `${entry.key} ${entry.linked ? again : ""}`, onStamp: requests?.onStamp, onStep: requests?.onStep,
    made: requests?.made, lateUrl: base, restore: draft ? { guestPhone: draft.phone, group: draft.group } : undefined });
  useEffect(() => {
    if (order && (card.guestPhone || card.group !== (order.groupStamps ?? 0) || sessionState().records.has(entry.key))) record(entry.key, order, { phone: card.guestPhone, group: card.group });
  }, [card.guestPhone, card.group]);
  useEffect(() => { if (card.now && card.now.state !== "waiting") followCheck(entry, card.now); }, [card.now]);

  const late = isLate({ at: entry.at, answeredAt: entry.answeredAt, test: entry.test, url: base }, lateMinutes, now) && card.main === "confirm";
  const press = (action: "done" | "ignore") => {
    if (!order?.id || Date.now() - opened.current < (moved ? MOVED_MS : SETTLE_MS)) return;
    card.touch();
    if (answerOrder(action, { base, order, stamp: action === "done" ? card.askStamp() : undefined, group: card.group, phone: card.typed })) onAnswered();
  };
  const cancelled = card.cancelled || entry.marks.state === "cancelled";
  const answerable = Boolean(order?.id) && !entry.test && !cancelled && Boolean(card.main);
  const status = entry.marks.state === "cancelled" && !card.status ? cancelledText(entry.marks.byGuest, ar) : card.status;
  const stampTo = card.canStamp && (order?.stamp || card.typed) && !card.stampedBefore ? order?.phone ?? card.typed : "";
  const shown = useGiftedOrder(order, cancelled);
  return (
    <article aria-labelledby={at} data-testid="open-order" data-order-key={entry.key} className="nx-open grid gap-3 py-2">
      <OrderHead order={order} title={entry.test ? (ar ? "رنة تجريبية" : "Test ring") : entry.title || (ar ? "طلب جديد" : "New order")} locale={locale} at={at} mark={late && <LateBadge locale={locale} />}
        due={entry.booked && !cancelled && <p className="grid gap-0.5" data-testid="booked-for" data-help="tour.order.due"><span className="text-base font-semibold">{dueLine(entry.booked.due, now, locale)}</span>
          <span className="text-sm text-muted-foreground">{startsText(entry.booked.start, now, locale)}</span></p>}>
        <span>{sinceText(entry.at, now, ar)}</span>
      </OrderHead>
      {shown ? (!shown.cancelled || shown.items.length > 0) && <><ContactDetails order={shown} locale={locale} /><Items order={shown} locale={locale} base={base} /></>
        : entry.body && <p className="text-lg break-words whitespace-pre-line">{entry.body}</p>}
      {status && <p role="status" data-help="tour.order.status" className="rounded-md bg-muted p-2 text-sm font-medium">{customerWords(status)}</p>}
      {order && !cancelled && <OrderWarnings order={order} ar={ar} western />}
      {place.loyalty && order?.id && !entry.test && order.gift !== "used" && <GiftPanel key={order.id} ar={ar} base={base} order={{ ...order, id: order.id }} manager={Boolean(place.manager)}
        closed={cancelled || entry.marks.state === "ignored"} cancelled={cancelled} onSignedOut={place.onSignedOut} example={Boolean(place.example)} />}
      {shown && (!shown.cancelled || shown.items.length > 0) && <><OrderTotals order={shown} locale={locale} />{shown.mode && <Reach order={shown} ar={ar} />}</>}
      {order && !cancelled && <>
        <GroupStamps card={card} cashier />
        <LoyaltyNumberForm card={card} cashier onConfirm={() => press("done")} />
      </>}
      {entry.hold === "failed" && entry.id && (
        <div role="alert" data-help="tour.order.failed" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/40 p-3">
          <p className="min-w-0 flex-1 text-sm font-medium text-destructive">{problemText(entry.problem ?? "failed", ar)}</p>
          {entry.problem === "gone"
            ? <Button type="button" variant="outline" size="touch" onClick={() => { answers.drop(entry.id!); closeEntry(entry); }}>{ar ? "إزالة" : "Remove"}</Button>
            : <Button type="button" variant="outline" size="touch" data-testid="try-again" data-help="tour.order.try-again" onClick={() => { answers.retry(entry.id!); onAnswered(); }}>{ar ? "حاول مرة أخرى" : "Try again"}</Button>}
        </div>
      )}
      {answerable && (
        <div className="grid gap-1.5">
          {stampTo && <p data-help="tour.order.stamp" className="text-sm text-muted-foreground">{ar ? "يضيف أيضًا ختمًا إلى " : "Also adds 1 stamp to "}<span dir="ltr">{masked(stampTo)}</span>{friendsText(card.group, ar)}</p>}
          <Button type="button" size="touch-lg" className={mainButton} data-testid="confirm-order" data-help="tour.order.confirm" onClick={() => press("done")}>
            {card.main === "show-stamp" ? (ar ? "عرض الختم" : "Show the stamp") : ar ? "تأكيد الطلب" : "Confirm order"}
          </Button>
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        {order ? <DetailsToggle ar={ar} open={details} onToggle={() => setDetails((value) => !value)} /> : <span />}
        {answerable && card.ignore && <Button type="button" variant="link" size="touch" className={textButton} data-testid="ignore-order" data-help="tour.order.ignore" aria-describedby={`${at}-ignore`} onClick={() => press("ignore")}>{ar ? "تجاهل" : "Ignore"}</Button>}
        {!answerable && (entry.linked || cancelled || entry.test || !order?.id) && (
          <Button type="button" variant="outline" size="touch" data-testid="close-order" data-help="tour.order.close" onClick={() => { closeEntry(entry); onAnswered(); }}>
            {!order?.id || entry.test ? (ar ? "إزالة من القائمة" : "Remove from list") : ar ? "إغلاق" : "Close"}
          </Button>
        )}
      </div>
      {answerable && card.ignore && <p id={`${at}-ignore`} className="-mt-2 text-end text-xs text-muted-foreground">{ar ? "للطلب الوهمي. لا يُحسب في المبيعات." : "For a fake order. Not counted in sales."}</p>}
      {details && shown && <Details order={shown} ar={ar} base={base} />}
    </article>
  );
}
