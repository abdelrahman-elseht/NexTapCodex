// The owner's page for one order, opened from its notification or from order history (docs/specs/ui-refactor/ORDER_SCREEN.md).
// It covers the screen underneath while the address carries `#order=` (pager-order.tsx): a New, Making, Ready bar, the order,
// two lines that open in place (loyalty stamp, bill), one main button and one quiet text button. The workspace shows it only
// after the owner's sign-in and access to the page are confirmed. Done and Ignore mark the order's limit row
// (domain/pager-order-guard.ts) through the route the caller passes. With loyalty on, Confirm also gives the guest's stamp in
// the same request when its conditions are met (owner, Dec 22; domain/loyalty-confirm.ts): the order always confirms, and the
// stamp line says "Stamped: 4 of 5" with Undo, or in a few words why there was no stamp. A table order with no number lets
// staff type the guest's WhatsApp number, before Confirm or after; Confirm also stamps the group's guests who added a
// number, as many as staff leave in the count. As it opens, the page asks the Worker what has become of the order (another phone answered it, someone cancelled it) and offers
// only the steps left; while it asks, or offline, it keeps what the notification and this phone know. A very big order comes
// cut short from its notification: only then the page reads the rest, once, and keeps the "more items" line if it cannot. What it knows and does
// is order-card-state.ts, shared with the cashier's open order; the parts both draw are order-card-parts.tsx.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button, buttonVariants } from "@/apps/shared/components/ui/button";
import { isLate } from "../counter-ring/late";
import { useGiftedOrder, useGiftReread, useOrderGift } from "../order-gift/store";
import { GiftSummary } from "../order-gift/summary";
import { CafeTimes } from "../order-history/cafe-times";
import { callLink, whatsappLink } from "./guest-card-share";
import { dueText, clock, masked, sinceText, tabName } from "./counter/orders/words";
import { useOrderCard, type OrderCard } from "./order-card-state";
import { asksNumber, GroupStamps, LoyaltyNumberForm, OrderWarnings, StampResult, StampRetry } from "./order-card-parts";
import { OrderBill, OrderLines, orderHeading, orderMoney } from "./order-lines";
import { CancelStep, minutesLeft, readyMessage, readyProblem, readyText, useReady, type MadeCalls } from "./order-made";
import { answeredState, markAnswered, markKeptOrder } from "./order-record";
import { stampedText } from "./order-stamp";
import { MADE_FOR_MS, readPagerOrder, type MarkPagerOrder, type OrderStampStep, type PagerOrder, type StampPagerOrder } from "./pager-order";
import { useWholeOrder, type ReadLines } from "./whole-order";

/** A second tap of a double tap would land on the button that took the first one's place. */
const SETTLE_MS = 500;
const STEPS = ["new", "making", "ready"] as const;

type Props = { locale: "en" | "ar"; onMark?: MarkPagerOrder; onStamp?: StampPagerOrder | undefined; onStep?: OrderStampStep | undefined;
  /** Ready and Cancel on a confirmed order, and the check as the page opens. */ made?: MadeCalls | undefined;
  /** All the lines of an order whose notification was cut short (order-history/server.ts wholeItems). */
  whole?: ReadLines | undefined;
  /** Any address under the order's `/owner/businesses/<id>/pages/<id>`, for that business's late-order minutes; the current one. */ pageUrl?: string;
  /** The branch's public address, for the WhatsApp words. */ guestPage?: string | null | undefined };

export function OrderPage(props: Props) {
  const { hash } = useLocation();
  const order = useMemo(() => readPagerOrder(hash), [hash]);
  // keyed by the order's address, so nothing pressed or typed on one order shows on the next
  return order ? <OpenOrder key={hash} order={order} {...props} /> : null;
}

function OpenOrder({ order, locale, onMark, onStamp, onStep, made, whole, pageUrl, guestPage }: Props & { order: PagerOrder }) {
  const location = useLocation();
  const navigate = useNavigate();
  const ar = locale === "ar";
  const card = useOrderCard({ ar, order, opened: order, resetKey: location.hash, checkKey: location.key, onStamp, onStep, made, lateUrl: pageUrl ?? location.pathname });
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const ready = useReady(order, made?.ready);
  // what the screen lists: the whole order once it is read, else what the notification carried
  const full = useWholeOrder(order, whole);
  const { gift } = useOrderGift(order.id);
  const lines = useGiftedOrder(full, card.cancelled);
  useGiftReread(order.id && made?.check ? () => void made.check!(order.id!).catch(() => null) : undefined);
  const { status, stampedBefore, stamped, cancelled, main, ignore, canStamp, typed, isConfirmed, cancelledHere, lateOrder, lateMinutes, now, doneAt, readyAt, gotAt } = card;

  // "‹ Orders": back to the screen it was opened on. A notification lands on Pager devices, which holds no orders, so from
  // there it goes to order history.
  const close = () => navigate({ pathname: location.pathname.replace(/\/pager-devices\/?$/, "/order-history"), search: location.search }, { replace: true });
  // Done frees the table's place under the 3-waiting limit; Ignore marks it fake, tells the guest's page it was not accepted, and flags that phone's next orders.
  const mark = async (action: "done" | "ignore") => {
    if (!order.id || !onMark || busy) return;
    card.touch();
    setBusy(true); setFailed(false);
    const answer = await onMark(order.id, action, action === "done" ? card.askStamp() : undefined).catch(() => false as const);
    setBusy(false);
    if (answer === false) { setFailed(true); return; }
    markKeptOrder(order.id, answeredState(action, answer));
    markAnswered(order.id);
    card.noteAnswer(answer, action === "done");
    if (action === "ignore" && !answer.already) close();
  };

  const got = !cancelled && Boolean(gotAt || now?.received || ready.done?.received);
  const isReady = !cancelled && (got || Boolean(readyAt || now?.ready || ready.done));
  const step = isReady ? 2 : isConfirmed ? 1 : 0;
  const within = Date.now() - order.receivedAt < MADE_FOR_MS;
  const canReady = Boolean(order.id && made && isConfirmed && !isReady && within);
  const act = order.id && onMark && main ? main : canReady ? "ready" : "close";

  const [settling, setSettling] = useState(false);
  const shownAct = useRef(act);
  useLayoutEffect(() => {
    if (shownAct.current === act) return;
    shownAct.current = act;
    setSettling(true);
    const timer = window.setTimeout(() => setSettling(false), SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [act]);
  const pressMain = () => {
    if (settling) return;
    if (act === "close") close();
    else if (act === "ready") void ready.press();
    else void mark("done");
  };

  const [clockNow, setClockNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setClockNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const at = Math.max(clockNow, order.receivedAt);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);

  const late = lateOrder ? isLate(lateOrder, lateMinutes) : false;
  const left = doneAt ? minutesLeft({ ...order, doneAt }, at) : null;
  let when: ReactNode = order.receivedAt > 0 ? sinceText(order.receivedAt, at, ar) : "";
  if (late) when = <span className="font-semibold text-destructive">{ar ? "متأخر · " : "Late · "}{when}</span>;
  else if (step === 1 && doneAt) when = <>{ar ? "تم التأكيد " : "Confirmed "}{clock(doneAt, ar)}{left !== null && <> · <span className={left < 0 ? "font-semibold text-destructive" : ""}>{dueText(-left, ar)}</span></>}</>;
  else if (step === 2) when = got ? (ar ? "تم الاستلام" : "Received") : readyAt && readyAt > 1 ? `${ar ? "جاهز منذ الساعة " : "Ready since "}${clock(readyAt, ar)}` : "";

  const total = lines.prices ? orderMoney(lines.prices.total, lines.prices.currency, locale) : "";
  const stampTo = canStamp && (order.stamp || typed) && !stampedBefore ? order.phone ?? typed : "";
  const chat = order.phone ? whatsappLink(order.phone) : null;
  const call = order.phone ? callLink(order.phone) : null;
  const readyChat = step === 2 && !got && order.phone ? whatsappLink(order.phone, readyMessage(ar, order, guestPage)) : null;

  const [open, setOpen] = useState<"loyalty" | "bill" | null>(order.groupStamps ? "loyalty" : null);
  // what the stamp did, or why it did not, opens its line by itself
  useEffect(() => { if (stamped || card.stampError || card.confirmMin) setOpen("loyalty"); }, [Boolean(stamped), card.stampError?.code, card.confirmMin]);
  const toggle = (line: "loyalty" | "bill") => setOpen((current) => current === line ? null : line);
  const loyalty = !cancelled && Boolean(canStamp || stamped || stampedBefore || card.stampError);

  return (
    <section aria-labelledby="pager-order-title" data-testid="order-page" className="fixed inset-0 z-40 flex flex-col bg-background">
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain" style={{ paddingTop: "env(safe-area-inset-top)" }}>
        <div className="mx-auto grid w-full max-w-md content-start gap-4 px-5 pb-4">
          <Button type="button" variant="link" size="touch" className="-ms-1 justify-self-start px-0 text-base text-foreground" data-testid="order-back" onClick={close}>
            <ChevronLeft aria-hidden="true" className="size-5 rtl:rotate-180" />{ar ? "الطلبات" : "Orders"}
          </Button>
          {!cancelled && (
            <ol className="flex gap-1.5" aria-label={ar ? "مرحلة الطلب" : "Where the order is"}>
              {STEPS.map((name, index) => (
                <li key={name} aria-current={index === step ? "step" : undefined}
                  className={`flex-1 border-t-4 pt-1.5 text-sm ${index <= step ? "border-primary" : "border-border"} ${index === step ? "font-semibold" : "text-muted-foreground"}`}>
                  {tabName[name][locale]}
                </li>
              ))}
            </ol>
          )}
          <div className="grid gap-0.5">
            <h2 id="pager-order-title" ref={heading} tabIndex={-1} className="text-2xl font-bold break-words outline-none">{orderHeading(order, locale)}</h2>
            {when ? <p className="text-sm text-muted-foreground">{when}</p> : null}
          </div>
          {status && <p role="status" className="rounded-md bg-muted p-3 text-sm font-medium">{status}</p>}
          {step === 2 && (
            <div className="grid gap-2">
              <p role="status" className="rounded-md bg-muted p-3 text-sm font-semibold">
                {got ? (ar ? "تم الاستلام." : "Received.") : ready.done ? readyText(ready.done, ar, order) : ar ? "جاهز، لم يُستلم بعد." : "Ready, not collected yet."}
              </p>
              {readyChat && <a className={buttonVariants({ size: "touch", variant: "secondary", className: "w-full" })} href={readyChat} target="_blank" rel="noreferrer">
                {ar ? "إرسال \"طلبك جاهز\" على واتساب" : "Send \"your order is ready\" on WhatsApp"}</a>}
            </div>
          )}
          <div className="grid gap-2 empty:hidden"><OrderWarnings order={order} ar={ar} gift={card.gift} /></div>
          {(!order.cancelled || lines.items.length > 0) && <OrderLines order={lines} locale={locale} roomy money={false} page />}
          {gift && <GiftSummary ar={ar} gift={gift} order={lines} off={card.cancelled} />}
          {order.phone && (
            <div className="flex flex-wrap items-center gap-2 text-base">
              <p className="me-auto"><span className="sr-only">{ar ? "رقم العميل: " : "Guest's number: "}</span><span dir="ltr">{order.phone}</span></p>
              {chat && <a className={buttonVariants({ size: "touch", variant: "secondary" })} href={chat} target="_blank" rel="noreferrer">{ar ? "واتساب" : "WhatsApp"}</a>}
              {call && <a className={buttonVariants({ size: "touch", variant: "secondary" })} href={call}>{ar ? "اتصال" : "Call"}</a>}
            </div>
          )}
          {(loyalty || order.prices) && (
            <div className="border-b">
              {loyalty && (
                <Line name="loyalty" label={ar ? "ختم الولاء" : "Loyalty stamp"} value={stampValue(card, ar)} open={open === "loyalty"} onToggle={() => toggle("loyalty")}>
                  {stampedBefore && !stamped && main !== "show-stamp" && !card.confirmed && <p className="text-sm">{ar ? "تم ختم بطاقة الولاء لهذا الطلب بالفعل." : "The loyalty stamp for this order was already given."}</p>}
                  {canStamp && order.stamp && !stamped && !stampedBefore && !isConfirmed && <p className="text-sm">{ar ? "التأكيد يضيف ختم الولاء لهذا الرقم أيضًا." : "Confirm also adds this number's loyalty stamp."}</p>}
                  <GroupStamps card={card} plain />
                  <LoyaltyNumberForm card={card} plain onConfirm={() => void mark("done")} />
                  <StampResult card={card} plain />
                  <StampRetry card={card} />
                </Line>
              )}
              {order.prices && (
                <Line name="bill" label={ar ? "الحساب" : "Bill"} value={<bdi className="tabular-nums">{total}</bdi>} open={open === "bill"} onToggle={() => toggle("bill")}>
                  <OrderBill order={lines} locale={locale} />
                </Line>
              )}
            </div>
          )}
          {order.receivedAt > 0 && <p className="text-sm text-muted-foreground">{ar ? `وصل الساعة ${clock(order.receivedAt, ar)}` : `Received at ${clock(order.receivedAt, ar)}`}</p>}
          {order.receivedAt > 0 && <CafeTimes locale={locale} />}
        </div>
      </div>
      <div data-testid="order-page-foot" className="max-h-[60dvh] overflow-y-auto" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
        <div className="mx-auto grid w-full max-w-md gap-2 px-5 pt-3 pb-3">
          {isConfirmed && !cancelled && !within && order.receivedAt > 0 && (
            <p className="text-sm text-muted-foreground">{ar ? "مرّ أكثر من 24 ساعة على هذا الطلب، فلم يعد «جاهز» و«إلغاء الطلب» متاحين." : "This order is more than 24 hours old, so Ready and Cancel are no longer available."}</p>
          )}
          {(act === "confirm" || act === "show-stamp") && stampTo && <p className="text-sm text-muted-foreground">{ar ? "التأكيد يضيف أيضًا ختمًا إلى " : "Confirm also adds 1 stamp to "}<bdi dir="ltr">{masked(stampTo)}</bdi></p>}
          {failed && <p role="alert" className="text-sm text-destructive">{ar ? "لم يُحفظ. حاول مرة أخرى." : "Not saved. Try again."}</p>}
          {ready.error && <p role="alert" className="text-sm text-destructive">{readyProblem(ready.error, ar)}</p>}
          <Button type="button" size="touch-lg" className="h-auto min-h-14 w-full py-3 text-lg whitespace-normal" data-testid="order-main" data-act={act}
            aria-disabled={settling || undefined} disabled={busy || ready.busy} onClick={pressMain}>
            {act === "confirm" ? <span>{ar ? "تأكيد الطلب" : "Confirm order"}{total && <> · <bdi>{total}</bdi></>}</span>
              : act === "show-stamp" ? (ar ? "عرض الختم" : "Show the stamp")
              : act === "ready" ? (ar ? "جاهز، نبّه العميل" : "Ready, tell the guest") : ar ? "إغلاق" : "Close"}
          </Button>
          {order.id && onMark && main && ignore && (
            <div className="grid justify-items-end">
              <Button type="button" variant="link" size="touch" className="px-0 text-base text-foreground" data-testid="order-ignore" aria-describedby="order-ignore-means" disabled={busy} onClick={() => void mark("ignore")}>
                {ar ? "تجاهل" : "Ignore"}
              </Button>
              <p id="order-ignore-means" className="-mt-2 text-xs text-muted-foreground">{ar ? "للطلب الوهمي. لا يُحسب في المبيعات." : "For a fake order. Not counted in sales."}</p>
            </div>
          )}
          {order.id && made && (isConfirmed || cancelledHere) && within && (
            // once cancelled, what became of the order reads before the Close button
            <div className={cancelledHere ? "order-first grid" : "grid"}><CancelStep ar={ar} order={order} cancel={made.cancel} onCancelled={card.cancelledNow} page /></div>
          )}
        </div>
      </div>
    </section>
  );
}

/** The stamp line's current value, readable without opening it. */
function stampValue(card: OrderCard, ar: boolean): ReactNode {
  const { stamped, stampError, stampedBefore, confirmed, typed, isConfirmed, order } = card;
  if (stamped) return stampedText(stamped.card, ar);
  if (stampError) return ar ? "لم يُختم" : "Not stamped";
  if (stampedBefore) return ar ? "تم الختم" : "Already given";
  if (asksNumber(card)) return typed ? <bdi dir="ltr">{typed}</bdi> : ar ? "إضافة رقم" : "Add number";
  if (confirmed) return ar ? "بدون ختم" : "No stamp";
  if (isConfirmed) return ar ? "لم يُضف بعد" : "Not given yet";
  return order?.stamp ? (ar ? "مع التأكيد" : "On confirm") : "";
}

/** One quiet line that opens in place: its name, its current value, and what it holds. */
function Line({ name, label, value, open, onToggle, children }: { name: string; label: string; value: ReactNode; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <div className="border-t">
      <button type="button" aria-expanded={open} aria-controls={`order-line-${name}`} data-testid={`order-line-${name}`} onClick={onToggle}
        className="flex min-h-12 w-full items-center justify-between gap-3 text-start text-base outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-muted">
        <span>{label}</span>
        <span className="flex min-w-0 items-center gap-1 text-muted-foreground">
          <span className="min-w-0 break-words">{value}</span>
          <ChevronRight aria-hidden="true" className={`size-4 shrink-0 ${open ? "rotate-90" : "rtl:rotate-180"}`} />
        </span>
      </button>
      <div id={`order-line-${name}`} hidden={!open} className={open ? "nx-open grid gap-3 pt-1 pb-3" : undefined}>{children}</div>
    </div>
  );
}
