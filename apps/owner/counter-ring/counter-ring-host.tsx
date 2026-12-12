// Counter mode on screen, built for a busy counter. One ring for any number of new orders (never one sound per order).
// While it rings: the full-screen red view with every new order, oldest first, each tagged table / delivery / pickup, and
// one big button. After that tap: the orders wait in one queue, oldest first, with the count ("5 waiting"); the oldest is
// shown big with one button to open it (its card has Done, Ignore and Stamp). While an order is open the queue shrinks
// to a "Next order" button, and the next order slides in once the card closes. Nothing is dropped: Hide only folds the
// queue into a small button that keeps the count. Orders staff opened stay under "Earlier orders" for a while. Loaded by
// the workspace only on phones that turned counter mode on (flag.ts).
import { useState, type RefCallback } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Badge } from "@/apps/shared/components/ui/badge";
import { Button } from "@/apps/shared/components/ui/button";
import { isCounterPhone } from "../counter-mode";
import { OrderKind, OrderLines } from "../screens/order-lines";
import { readPagerOrder, type PagerOrder } from "../screens/pager-order";
import { ringCopy } from "./copy";
import { isLate, useLateMinutes, useLateTick } from "./late";
import { LateBadge } from "./late-badge";
import { dismissOrders, queueOf, retrySound, silence, useCounterRing, type CounterOrder } from "./store";

/** The order's details from its `#order=` link (null for a test ring or an order from an older app version). */
const linesOf = (order: CounterOrder): PagerOrder | null => {
  const at = order.url?.indexOf("#") ?? -1;
  return order.url && at >= 0 ? readPagerOrder(order.url.slice(at)) : null;
};

/** Order history of the order's page, in the owner app (a cashier-mode phone has no history screen). */
const historyOf = (order: CounterOrder | undefined): string | null => {
  const page = order?.url ? /^\/owner\/businesses\/[^/]+\/pages\/[^/#]+\//.exec(order.url)?.[0] : null;
  return page && !isCounterPhone() ? `${page}order-history` : null;
};

/** A short slide up when the next order takes the place of the one just handled; skipped for "reduce motion".
 * Transform and opacity only, so a weak phone does not redraw the page. */
const slideIn: RefCallback<HTMLElement> = (element) => {
  if (!element || typeof element.animate !== "function") return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  element.animate([{ opacity: 0, transform: "translateY(12px)" }, { opacity: 1, transform: "none" }], { duration: 180, easing: "ease-out" });
};

function OrderBody({ order, locale, large, max }: { order: CounterOrder; locale: "en" | "ar"; large?: boolean; max?: number }) {
  const lines = linesOf(order);
  if (lines) return <OrderLines order={lines} locale={locale} large={large === true} {...(max ? { max } : {})} />;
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

export default function CounterRingHost({ locale }: { locale: "en" | "ar" }) {
  const state = useCounterRing();
  const navigate = useNavigate();
  const location = useLocation();
  const [view, setView] = useState<"new" | "earlier" | null>(null);
  const [folded, setFolded] = useState(false);
  const [all, setAll] = useState(false);
  const [tall, setTall] = useState(false);
  const t = ringCopy[locale];
  const dir = locale === "ar" ? "rtl" : "ltr";
  // Late: one shared timer for every listed order (late.ts); the rule is the Worker's domain/late-order.ts.
  const everyOrder = [...state.orders, ...state.handled];
  const minutesOf = useLateMinutes(everyOrder.map((order) => order.url));
  useLateTick(everyOrder, minutesOf);
  const lateOf = (order: CounterOrder) => isLate(order, minutesOf(order.url));
  if (!state.wanted) return null;
  const time = (at: number) => new Date(at).toLocaleTimeString(locale === "ar" ? "ar-EG" : "en-GB", { hour: "2-digit", minute: "2-digit" });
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
            <OrderBody order={queue[0]!} locale={locale} large />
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
                  <span className="shrink-0 text-sm opacity-80" dir="ltr">{time(order.at)}</span>
                </span>
                <OrderBody order={order} locale={locale} max={3} />
              </li>
            ))}
          </ol>
        )}
        <button type="button" onClick={() => (single ? open(queue[0]!) : silence())}
          className="mx-auto shrink-0 rounded-full bg-white px-10 py-5 text-2xl font-bold text-red-700 shadow-lg outline-none focus-visible:ring-4 focus-visible:ring-white/70">
          {single ? t.gotIt : t.showQueue}
        </button>
        {state.blocked && (
          <button type="button" onClick={() => void retrySound()} className="shrink-0 text-base underline">{t.tapForSound}</button>
        )}
      </div>
    );
  }

  const tapBar = !state.armed && queue.length > 0 && (
    <div role="status" dir={dir}
      className="fixed inset-x-3 top-3 z-[90] flex min-h-11 items-center rounded-xl border bg-amber-100 p-3 text-amber-950 shadow-lg"
      style={{ marginTop: "env(safe-area-inset-top)" }}>
      <p className="text-sm">{t.tapAnywhere}</p>
    </div>
  );

  // A small button at the bottom on the side away from the app's "+" button, so neither covers the other.
  const pill = (label: string, onClick: () => void, strong = false) => (
    <Button type="button" variant={strong ? "default" : "outline"} size={strong ? "touch" : "sm"} dir={dir} data-testid="counter-pill"
      className="fixed bottom-3 start-3 z-[90] max-w-[calc(100vw-6rem)] shadow-lg" style={{ marginBottom: "env(safe-area-inset-bottom)" }} onClick={onClick}>
      {label}
    </Button>
  );

  if (queue.length && view !== "earlier" && (cardOpen || folded)) {
    return <>{tapBar}{cardOpen ? pill(t.nextOrder(queue.length), () => open(queue[0]!), true) : pill(t.waiting(queue.length), () => setFolded(false), true)}</>;
  }

  const shown = view === "earlier" && state.handled.length ? "earlier" : queue.length ? "new" : null;
  if (shown) {
    const list = shown === "new" ? queue : state.handled;
    const history = historyOf(list[0]);
    const heading = shown === "new" ? t.waiting(list.length) : t.earlierTitle;
    const current = shown === "new" && !all ? list[0] : undefined;
    const openLabel = (order: CounterOrder) => (!order.url ? t.gotIt : linesOf(order)?.stamp ? t.openStamp : t.open);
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
              <span className="shrink-0 text-xs text-muted-foreground" dir="ltr">{t.position(1, list.length)} · {time(current.at)}</span>
            </div>
            <OrderBody order={current} locale={locale} large />
            <Button type="button" size="touch" className="w-full" onClick={() => open(current)}>{openLabel(current)}</Button>
          </div>
        ) : (
          <ol className="grid min-h-0 gap-2 overflow-y-auto overscroll-contain p-3">
            {list.map((order, index) => (
              <li key={order.tag} className="grid min-w-0 gap-2 rounded-lg bg-muted/60 p-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-2">
                    {shown === "new" && <span className="grid size-6 shrink-0 place-items-center rounded-full bg-foreground text-xs font-bold text-background tabular-nums">{index + 1}</span>}
                    <Heading order={order} size="text-base" locale={locale} late={lateOf(order)} />
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground" dir="ltr">{time(order.at)}</span>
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
        {history || (shown === "new" && state.handled.length) || (shown === "earlier" && queue.length) ? (
          <div className="flex shrink-0 flex-wrap gap-2 border-t p-2">
            {shown === "new" && state.handled.length > 0 && <Button type="button" variant="ghost" size="sm" onClick={() => setView("earlier")}>{t.earlier(state.handled.length)}</Button>}
            {shown === "earlier" && queue.length > 0 && <Button type="button" variant="ghost" size="sm" onClick={() => setView("new")}>{t.backToNew}</Button>}
            {history && <Button type="button" variant="ghost" size="sm" onClick={() => { setView(null); navigate(history); }}>{t.history}</Button>}
          </div>
        ) : null}
      </div>
    );
    return <>{tapBar}{sheet}</>;
  }

  if (state.armed && state.handled.length) return pill(t.earlier(state.handled.length), () => setView("earlier"));
  return null;
}
