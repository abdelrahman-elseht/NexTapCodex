// Counter mode on screen, built for a busy counter. Until a tap unlocks sound after the app opens, a full-screen
// "Tap anywhere to turn the ring on" covers the app. One ring for any number of new orders (never one sound per order).
// While it rings: the full-screen red view with every new order, oldest first, each tagged table / delivery / pickup, and
// one big button. After that tap: the orders wait in one queue, oldest first, with the count ("5 waiting"); the oldest is
// shown big with one button to open it (its card has Done, Ignore and Stamp). While an order is open the queue shrinks
// to a "Next order" button, and the next order slides in once the card closes. Nothing is dropped: Hide only folds the
// queue into a small button that keeps the count. Orders staff opened and have not confirmed or ignored stay under "Not confirmed" (swipe or tap to answer). Loaded by
// the workspace only on phones that turned counter mode on (flag.ts). This is the owner's own phone; a cashier phone gets
// cashier-ring.tsx instead, where the waiting orders are the cashier screen's New tab.
import { useRef, useState, type PointerEvent as ReactPointerEvent, type RefCallback } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Badge } from "@/apps/shared/components/ui/badge";
import { Button } from "@/apps/shared/components/ui/button";
import { clockTime } from "@/apps/shared/clock";
import { isCounterPhone } from "../counter-mode";
import { cafeZone } from "../order-history/safety";
import { alreadyText } from "../screens/counter/orders/notice-text";
import { OrderKind, OrderLines } from "../screens/order-lines";
import { answeredState, markKeptOrder } from "../screens/order-record";
import { friendsText, groupText, lostGiftText, onlyGroupText, readConfirm, stampedText, stampProblem, type ConfirmOutcome, type ConfirmReply, type MarkAlready, type StampOutcome } from "../screens/order-stamp";
import { readPagerOrder, type PagerOrder } from "../screens/pager-order";
import { masked } from "../screens/counter/orders/words";
import { ringCopy } from "./copy";
import { isLate, useLateMinutes, useLateTick } from "./late";
import { LateBadge } from "./late-badge";
import { dismissOrders, markOrderAnswered, queueOf, retrySound, silence, useCounterRing, type CounterOrder } from "./store";
import { ownerRequest } from "../api";
import CashierRing from "./cashier-ring";
import { TapGate } from "./tap-gate";

/** The order's details from its `#order=` link (null for a test ring or an order from an older app version). */
const linesOf = (order: CounterOrder): PagerOrder | null => {
  const at = order.url?.indexOf("#") ?? -1;
  return order.url && at >= 0 ? readPagerOrder(order.url.slice(at)) : null;
};

/** Order history of the order's page. */
const historyOf = (order: CounterOrder | undefined): string | null => {
  const page = order?.url ? /^\/owner\/businesses\/[^/]+\/pages\/[^/#]+\//.exec(order.url)?.[0] : null;
  return page ? `${page}order-history` : null;
};

/** Confirms or ignores an earlier order from the list, through the same route its order card uses; Confirm stamps the
 * guest's card too, as there, and the cards of the friends in a group order (the row says how many; Open can lower it). False when the server did not take it (another phone's answer counts). */
async function answerFromList(order: CounterOrder, action: "done" | "ignore"): Promise<false | ConfirmOutcome> {
  const lines = linesOf(order);
  const id = lines?.id;
  const stamp = action === "done" && lines?.stamp ? lines.groupStamps ? { group: lines.groupStamps } : {} : undefined;
  const page = order.url ? /^\/owner\/businesses\/[^/]+\/pages\/([^/#]+)\//.exec(order.url) : null;
  if (!id || !page) return false;
  const deviceId = localStorage.getItem(`nextap.pager.deviceId.${decodeURIComponent(page[1]!)}`) ?? undefined;
  const reply = await ownerRequest<ConfirmReply | undefined>(`${page[0]}pager/orders/${encodeURIComponent(id)}`, { method: "POST", body: JSON.stringify({ action, deviceId, stamp }) }).then((answer) => answer ?? {}, () => false as const);
  if (reply === false) return false;
  markOrderAnswered(id, Date.now(), markKeptOrder(id, answeredState(action, reply)));
  return readConfirm(reply, false);
}

/** What an Ignore says when the order was answered elsewhere first, so nothing was ignored. */
const notIgnored = ({ by, guestCancelled, staffCancelled }: MarkAlready, ar: boolean) => guestCancelled ? (ar ? "ألغى العميل هذا الطلب." : "The customer cancelled this order.")
  : staffCancelled ? (ar ? "ألغى الموظفون هذا الطلب." : "Staff cancelled this order.") : alreadyText(by, ar, true);

/** One earlier order, compact: swipe toward the end to confirm, toward the start to ignore (owner, Dec 13), or use its
 * buttons. A confirmed or ignored order leaves the list (it stays in order history). */
function EarlierRow({ order, locale, late, time, onOpen, onStamp, onRefused }: { order: CounterOrder; locale: "en" | "ar"; late: boolean; time: string; onOpen: () => void;
  /** The row leaves the list once confirmed, so the list says what became of the stamp. */ onStamp: (stamp: StampOutcome) => void;
  /** And why an Ignore changed nothing, or what to charge when the order's loyalty gift was gone. */ onRefused: (text: string) => void }) {
  const t = ringCopy[locale];
  const row = useRef<HTMLLIElement>(null);
  const drag = useRef<{ x: number; y: number; dx: number; on: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const lines = linesOf(order);
  const answerable = Boolean(lines?.id);
  const run = async (action: "done" | "ignore") => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    const answer = await answerFromList(order, action);
    setBusy(false);
    const lost = answer ? lostGiftText(answer.gift, locale === "ar") : "";
    if (lost) onRefused(lost);
    else if (answer && answer.stamp) onStamp(answer.stamp);
    if (answer && answer.already && action === "ignore") onRefused(notIgnored(answer.already, locale === "ar"));
    if (!answer) { setFailed(true); if (row.current) row.current.style.transform = ""; }
  };
  const sign = locale === "ar" ? -1 : 1;   // toward the end of the line is right in English, left in Arabic
  const move = (event: ReactPointerEvent<HTMLLIElement>) => {
    const d = drag.current;
    if (!d || !row.current) return;
    const dx = event.clientX - d.x;
    if (!d.on && Math.abs(event.clientY - d.y) > Math.abs(dx)) { drag.current = null; return; }   // a scroll, not a swipe
    if (!d.on && Math.abs(dx) < 8) return;
    d.on = true;
    d.dx = dx;
    row.current.style.transform = `translateX(${dx}px)`;
    row.current.dataset.swipe = dx * sign > 0 ? "done" : "ignore";
  };
  const end = () => {
    const d = drag.current;
    drag.current = null;
    if (!row.current || !d?.on) return;
    const far = Math.abs(d.dx) > Math.min(110, row.current.offsetWidth * 0.33);
    row.current.style.transition = "transform 160ms ease-out";
    row.current.style.transform = far ? `translateX(${Math.sign(d.dx) * row.current.offsetWidth}px)` : "";
    window.setTimeout(() => { if (row.current) row.current.style.transition = ""; }, 170);
    if (far) void run(d.dx * sign > 0 ? "done" : "ignore");
  };
  return (
    <li ref={row} className="relative grid min-w-0 touch-pan-y gap-1 rounded-lg bg-muted/60 p-2.5"
      onPointerDown={answerable ? (event) => { drag.current = { x: event.clientX, y: event.clientY, dx: 0, on: false }; } : undefined}
      onPointerMove={answerable ? move : undefined} onPointerUp={end} onPointerCancel={end}>
      <div className="flex items-center justify-between gap-2">
        <Heading order={order} size="text-sm" locale={locale} late={late} />
        <span className="shrink-0 text-xs text-muted-foreground" dir="ltr">{time}</span>
      </div>
      <OrderBody order={order} locale={locale} max={2} />
      {lines?.stamp && lines.phone && lines.groupStamps && <p className="text-xs text-muted-foreground">{locale === "ar" ? "التأكيد يضيف ختمًا إلى " : "Confirm adds 1 stamp to "}<span dir="ltr">{masked(lines.phone)}</span>{friendsText(lines.groupStamps, locale === "ar")}</p>}
      <div className="flex flex-wrap gap-1.5">
        {answerable && <Button type="button" size="sm" disabled={busy} onClick={() => void run("done")}>{t.confirm}</Button>}
        {answerable && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void run("ignore")}>{t.ignore}</Button>}
        <Button type="button" size="sm" variant="ghost" onClick={onOpen}>{t.open}</Button>
      </div>
      {failed && <p role="alert" className="text-xs text-destructive">{t.answerFailed}</p>}
    </li>
  );
}

/** A short slide up when the next order takes the place of the one just handled; skipped for "reduce motion".
 * Transform and opacity only, so a weak phone does not redraw the page. */
const slideIn: RefCallback<HTMLElement> = (element) => {
  if (!element || typeof element.animate !== "function") return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  element.animate([{ opacity: 0, transform: "translateY(12px)" }, { opacity: 1, transform: "none" }], { duration: 180, easing: "ease-out" });
};

function OrderBody({ order, locale, large, max, onRed }: { order: CounterOrder; locale: "en" | "ar"; large?: boolean; max?: number; onRed?: boolean }) {
  const lines = linesOf(order);
  if (lines) return <OrderLines order={lines} locale={locale} large={large === true} onRed={onRed === true} {...(max ? { max } : {})} />;
  return order.body ? <p className={`whitespace-pre-line break-words ${large ? "text-xl" : "text-sm"}`}>{order.body}</p> : null;
}

/** Where the order goes (coloured tag) and the guest's name, or the notification's title for a test or older order. */
function Heading({ order, size, locale, late = false, onRed = false }: { order: CounterOrder; size: string; locale: "en" | "ar"; late?: boolean; onRed?: boolean }) {
  const t = ringCopy[locale];
  const lines = linesOf(order);
  if (!lines) {
    return (
      <span className="flex min-w-0 flex-wrap items-center gap-2">
        <span className={`min-w-0 break-words font-bold ${size}`}>{order.test ? t.test : order.title || t.newOrder}</span>
        {late && <LateBadge locale={locale} onRed={onRed} />}
      </span>
    );
  }
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-2">
      {late && <LateBadge locale={locale} onRed={onRed} />}
      <OrderKind order={lines} locale={locale} />
      {lines.name && <span className={`min-w-0 break-words font-bold ${size}`} dir="auto">{lines.name}</span>}
      {lines.repeat && <Badge className="bg-amber-100 text-amber-950">{locale === "ar" ? "قد يكون مكررًا" : "Possible repeat"}</Badge>}
    </span>
  );
}

/** Counter mode on either phone: the cashier screen's ring, or the owner's. */
export default function CounterRingHost({ locale }: { locale: "en" | "ar" }) {
  return isCounterPhone() ? <CashierRing locale={locale} /> : <OwnerRing locale={locale} />;
}

function OwnerRing({ locale }: { locale: "en" | "ar" }) {
  const state = useCounterRing();
  const navigate = useNavigate();
  const location = useLocation();
  const [view, setView] = useState<"new" | "earlier" | null>(null);
  const [folded, setFolded] = useState(false);
  const [all, setAll] = useState(false);
  const [tall, setTall] = useState(false);
  // What Confirm from the list did to the guest's card, for a few seconds; Open shows the order's card, with Undo.
  const [told, setTold] = useState<{ text: string; url: string | undefined } | null>(null);
  const toldTimer = useRef(0);
  const tell = (order: CounterOrder, text: string) => {
    setTold({ text, url: order.url ?? undefined });
    window.clearTimeout(toldTimer.current);
    toldTimer.current = window.setTimeout(() => setTold(null), 8000);
  };
  const tellStamp = (order: CounterOrder, stamp: StampOutcome) => {
    const ar = locale === "ar";
    tell(order, stamp.ok ? stampedText(stamp.card, ar) + groupText(stamp.groupStamped, linesOf(order)?.groupStamps ?? 0, ar)
      : `${stamp.groupStamped ? `${ar ? "تم التأكيد." : "Confirmed."} ${onlyGroupText(stamp.groupStamped, ar)}` : ar ? "تم التأكيد بدون ختم." : "Confirmed, no stamp."} ${stampProblem(stamp.error, ar, stamp.nextStampAt)}`);
  };
  const t = ringCopy[locale];
  const dir = locale === "ar" ? "rtl" : "ltr";
  // Late: one shared timer for every listed order (late.ts); the rule is the Worker's domain/late-order.ts.
  const everyOrder = [...state.orders, ...state.handled];
  // Earlier orders: opened on this phone and still not confirmed or ignored (owner, Dec 13: confirmed ones leave the list).
  const earlier = state.handled.filter((order) => order.answeredAt === undefined && !order.test);
  const minutesOf = useLateMinutes(everyOrder.map((order) => order.url));
  useLateTick(everyOrder, minutesOf);
  const lateOf = (order: CounterOrder) => isLate(order, minutesOf(order.url));
  if (!state.wanted) return null;
  // each order's time on its own café's clock: one phone can ring for more than one place
  const time = (order: CounterOrder) => {
    const page = order.url ? /\/pages\/([^/#]+)/.exec(order.url)?.[1] : undefined;
    return clockTime(order.at, locale === "ar" ? "ar" : "en", page ? cafeZone(decodeURIComponent(page)) : undefined);
  };
  const queue = queueOf(state.orders);
  // An order card is open on the page (it has Done, Ignore and Stamp): the queue steps aside so the card is fully visible.
  const cardOpen = location.hash.startsWith("#order=");

  const open = (order: CounterOrder) => {
    silence();
    dismissOrders([order.tag]);
    setView(null);
    setFolded(false);
    if (order.url) navigate(order.url);
  };

  if (state.ringing && queue.length) {
    const single = queue.length === 1;
    return (
      <div role="alertdialog" aria-modal="true" aria-labelledby="counter-ring-title" dir={dir}
        className="fixed inset-0 z-[100] flex flex-col gap-4 bg-red-600 p-5 text-white"
        style={{ paddingTop: "max(1.25rem, env(safe-area-inset-top))", paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))" }}>
        <p id="counter-ring-title" className="text-center text-3xl font-bold leading-tight">{single ? t.newOrder : t.orders(queue.length)}</p>
        {single ? (
          <div className="grid min-h-0 flex-1 content-start gap-3 overflow-y-auto overscroll-contain rounded-2xl bg-white/10 p-4" data-testid="counter-ring-lines">
            <Heading order={queue[0]!} size="text-2xl" locale={locale} late={lateOf(queue[0]!)} onRed />
            <OrderBody order={queue[0]!} locale={locale} large onRed />
          </div>
        ) : (
          <ol className="grid min-h-0 flex-1 content-start gap-3 overflow-y-auto overscroll-contain" data-testid="counter-ring-list">
            {queue.map((order, index) => (
              <li key={order.tag} className="grid gap-2 rounded-2xl bg-white/10 p-4">
                <span className="flex items-center justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-white text-sm font-bold text-red-700 tabular-nums">{index + 1}</span>
                    <Heading order={order} size="text-xl" locale={locale} late={lateOf(order)} onRed />
                  </span>
                  <span className="shrink-0 text-sm opacity-80" dir="ltr">{time(order)}</span>
                </span>
                <OrderBody order={order} locale={locale} max={3} onRed />
              </li>
            ))}
          </ol>
        )}
        <button type="button" onClick={() => (single ? open(queue[0]!) : silence())}
          className="mx-auto shrink-0 rounded-full bg-white px-10 py-5 text-2xl font-bold text-red-700 shadow-lg outline-none focus-visible:ring-4 focus-visible:ring-white/70">
          {!single ? t.showQueue : queue[0]!.url ? t.openOrder : t.stop}
        </button>
        {state.blocked && (
          <button type="button" onClick={() => void retrySound()} className="shrink-0 text-base underline">{t.tapForSound}</button>
        )}
      </div>
    );
  }

  if (!state.armed) return <TapGate locale={locale} waiting={queue.length} />;

  // A small button at the bottom on the side away from the app's "+" button, so neither covers the other. While it shows, the
  // page gets room at its end so the button never covers an order card's last lines or its buttons (Job 7).
  const pill = (label: string, onClick: () => void, strong = false) => (<>
    <style>{"body{padding-bottom:calc(5rem + env(safe-area-inset-bottom))}"}</style>
    <Button type="button" variant={strong ? "default" : "outline"} size={strong ? "touch" : "sm"} dir={dir} data-testid="counter-pill"
      className="fixed bottom-3 start-3 z-[90] max-w-[calc(100vw-6rem)] shadow-lg" style={{ marginBottom: "env(safe-area-inset-bottom)" }} onClick={onClick}>
      {label}
    </Button>
  </>);

  if (queue.length && view !== "earlier" && (cardOpen || folded)) {
    return <>{cardOpen ? pill(t.nextOrder(queue.length), () => open(queue[0]!), true) : pill(t.waiting(queue.length), () => setFolded(false), true)}</>;
  }

  const toast = told && (
    <div role="status" dir={dir} data-testid="counter-stamp-told" className="fixed inset-x-2 top-2 z-[95] flex items-center justify-between gap-2 rounded-lg border bg-card p-3 text-sm shadow-xl"
      style={{ marginTop: "env(safe-area-inset-top)" }}>
      <span className="min-w-0">{told.text}</span>
      {told.url && <Button type="button" variant="outline" size="sm" onClick={() => { setTold(null); setView(null); navigate(told.url!); }}>{t.open}</Button>}
    </div>
  );

  const shown = view === "earlier" && earlier.length ? "earlier" : queue.length ? "new" : null;
  if (shown) {
    const list = shown === "new" ? queue : earlier;
    const history = historyOf(list[0]);
    const heading = shown === "new" ? t.waiting(list.length) : t.earlierTitle;
    const current = shown === "new" && !all ? list[0] : undefined;
    const openLabel = (order: CounterOrder) => (!order.url ? t.removeFromList : linesOf(order)?.stamp ? t.openStamp : t.open);
    const sheet = (
      <div role="region" aria-label={heading} dir={dir} data-testid="counter-sheet"
        className={`fixed inset-x-2 bottom-2 z-[90] flex flex-col overflow-hidden rounded-xl border bg-card shadow-xl ${tall ? "max-h-[85dvh]" : "max-h-[60dvh]"}`}
        style={{ marginBottom: "env(safe-area-inset-bottom)" }}>
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b p-3">
          <p className="min-w-0 flex-1 text-lg font-bold">{heading}</p>
          {shown === "new" && list.length > 1 && (
            <Button type="button" variant="outline" size="sm" aria-pressed={all} onClick={() => setAll((value) => !value)}>{all ? t.oneByOne : t.all}</Button>
          )}
          <Button type="button" variant="outline" size="sm" aria-expanded={tall} onClick={() => setTall((value) => !value)}>{tall ? t.smaller : t.bigger}</Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => { if (shown === "new") setFolded(true); setView(null); }}>{t.hide}</Button>
        </div>
        {current ? (
          <div key={current.tag} ref={slideIn} className="grid min-h-0 gap-3 overflow-y-auto overscroll-contain p-3" data-testid="counter-current">
            <div className="flex items-center justify-between gap-3">
              <Heading order={current} size="text-lg" locale={locale} late={lateOf(current)} />
              <span className="shrink-0 text-xs text-muted-foreground" dir="ltr">{t.position(1, list.length)} · {time(current)}</span>
            </div>
            <OrderBody order={current} locale={locale} large />
            <Button type="button" size="touch" className="w-full" onClick={() => open(current)}>{openLabel(current)}</Button>
          </div>
        ) : (
          <ol className="grid min-h-0 gap-2 overflow-y-auto overflow-x-hidden overscroll-contain p-3">
            {shown === "earlier" && <p className="text-xs text-muted-foreground">{t.swipeHelp}</p>}
            {shown === "earlier" ? list.map((order) => (
              <EarlierRow key={order.tag} order={order} locale={locale} late={lateOf(order)} time={time(order)}
                onStamp={(stamp) => tellStamp(order, stamp)} onRefused={(text) => tell(order, text)} onOpen={() => { setView(null); if (order.url) navigate(order.url); }} />
            )) : list.map((order, index) => (
              <li key={order.tag} className="grid min-w-0 gap-2 rounded-lg bg-muted/60 p-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-2">
                    {shown === "new" && <span className="grid size-6 shrink-0 place-items-center rounded-full bg-foreground text-xs font-bold text-background tabular-nums">{index + 1}</span>}
                    <Heading order={order} size="text-base" locale={locale} late={lateOf(order)} />
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground" dir="ltr">{time(order)}</span>
                </div>
                <OrderBody order={order} locale={locale} />
                <Button type="button" size="touch" className="justify-self-start" onClick={() => {
                  if (shown === "new") { open(order); return; }
                  setView(null);
                  if (order.url) navigate(order.url);
                }}>
                  {openLabel(order)}
                </Button>
              </li>
            ))}
          </ol>
        )}
        {history || (shown === "new" && earlier.length) || (shown === "earlier" && queue.length) ? (
          <div className="flex shrink-0 flex-wrap gap-2 border-t p-2">
            {shown === "new" && earlier.length > 0 && <Button type="button" variant="ghost" size="sm" onClick={() => setView("earlier")}>{t.earlier(earlier.length)}</Button>}
            {shown === "earlier" && queue.length > 0 && <Button type="button" variant="ghost" size="sm" onClick={() => setView("new")}>{t.backToNew}</Button>}
            {history && <Button type="button" variant="ghost" size="sm" onClick={() => { setView(null); navigate(history); }}>{t.history}</Button>}
          </div>
        ) : null}
      </div>
    );
    return <>{toast}{sheet}</>;
  }

  if (state.armed && earlier.length) return <>{toast}{pill(t.earlier(earlier.length), () => setView("earlier"))}</>;
  return toast;
}
