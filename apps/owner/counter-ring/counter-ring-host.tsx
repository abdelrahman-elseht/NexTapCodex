// Counter mode on screen: the full-screen ringing view (the order's lines, or every new order when several came), the
// order list after the ring stops, the earlier (handled) orders, and a bar after the app reopens (sound needs a new tap
// each time the app is opened). Loaded by the workspace only on phones that turned counter mode on (flag.ts). Opening an
// order uses the same `#order=` card as a notification tap; that card has Done, Ignore and Stamp.
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/apps/shared/components/ui/button";
import { isCounterPhone } from "../counter-mode";
import { OrderLines } from "../screens/order-lines";
import { readPagerOrder, type PagerOrder } from "../screens/pager-order";
import { ringCopy } from "./copy";
import { dismissOrders, retrySound, silence, turnCounterRingOn, useCounterRing, type CounterOrder } from "./store";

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

function OrderBody({ order, locale, large, max }: { order: CounterOrder; locale: "en" | "ar"; large?: boolean; max?: number }) {
  const lines = linesOf(order);
  if (lines) return <OrderLines order={lines} locale={locale} large={large === true} {...(max ? { max } : {})} />;
  return order.body ? <p className={`whitespace-pre-line break-words ${large ? "text-xl" : "text-sm"}`}>{order.body}</p> : null;
}

export default function CounterRingHost({ locale }: { locale: "en" | "ar" }) {
  const state = useCounterRing();
  const navigate = useNavigate();
  const [view, setView] = useState<"new" | "earlier" | null>(null);
  const [tall, setTall] = useState(false);
  const t = ringCopy[locale];
  const dir = locale === "ar" ? "rtl" : "ltr";
  if (!state.wanted) return null;
  const title = (order: CounterOrder) => (order.test ? t.test : order.title || t.newOrder);
  const time = (at: number) => new Date(at).toLocaleTimeString(locale === "ar" ? "ar-EG" : "en-GB", { hour: "2-digit", minute: "2-digit" });

  const open = (order: CounterOrder) => {
    silence();
    dismissOrders([order.tag]);
    setView(null);
    if (order.url) navigate(order.url);
  };

  if (state.ringing && state.orders.length) {
    const [latest] = state.orders;
    const single = state.orders.length === 1;
    return (
      <div role="alertdialog" aria-modal="true" aria-labelledby="counter-ring-title" dir={dir}
        className="fixed inset-0 z-[100] flex flex-col gap-4 bg-red-600 p-5 text-white"
        style={{ paddingTop: "max(1.25rem, env(safe-area-inset-top))", paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))" }}>
        <p id="counter-ring-title" className="text-center text-3xl font-bold leading-tight">{single ? title(latest!) : t.orders(state.orders.length)}</p>
        {single ? (
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-2xl bg-white/10 p-4" data-testid="counter-ring-lines">
            <OrderBody order={latest!} locale={locale} large />
          </div>
        ) : (
          <ul className="grid min-h-0 flex-1 content-start gap-3 overflow-y-auto overscroll-contain" data-testid="counter-ring-list">
            {state.orders.map((order) => (
              <li key={order.tag}>
                <button type="button" onClick={() => open(order)}
                  className="grid w-full gap-2 rounded-2xl bg-white/10 p-4 text-start outline-none focus-visible:ring-4 focus-visible:ring-white/70">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 break-words text-xl font-bold">{title(order)}</span>
                    <span className="shrink-0 text-sm opacity-80" dir="ltr">{time(order.at)}</span>
                  </span>
                  <OrderBody order={order} locale={locale} max={4} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <button type="button" onClick={() => (single ? open(latest!) : silence())}
          className="mx-auto shrink-0 rounded-full bg-white px-10 py-5 text-2xl font-bold text-red-700 shadow-lg outline-none focus-visible:ring-4 focus-visible:ring-white/70">
          {single ? t.gotIt : t.stop}
        </button>
        {state.blocked && (
          <button type="button" onClick={() => void retrySound()} className="shrink-0 text-base underline">{t.tapForSound}</button>
        )}
      </div>
    );
  }

  const shown = view === "earlier" && state.handled.length ? "earlier" : state.orders.length ? "new" : null;
  if (shown) {
    const list = shown === "new" ? state.orders : state.handled;
    const history = historyOf(list[0]);
    const heading = shown === "new" ? t.orders(list.length) : t.earlierTitle;
    return (
      <div role="region" aria-label={heading} dir={dir} data-testid="counter-sheet"
        className={`fixed inset-x-2 bottom-2 z-[90] flex flex-col overflow-hidden rounded-xl border bg-card shadow-xl ${tall ? "max-h-[85dvh]" : "max-h-[55dvh]"}`}
        style={{ marginBottom: "env(safe-area-inset-bottom)" }}>
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b p-3">
          <p className="min-w-0 flex-1 text-base font-semibold">{heading}</p>
          {!state.armed && <Button type="button" size="sm" onClick={() => void turnCounterRingOn()}>{t.resume}</Button>}
          <Button type="button" variant="outline" size="sm" aria-expanded={tall} onClick={() => setTall((value) => !value)}>{tall ? t.smaller : t.bigger}</Button>
          <Button type="button" variant="ghost" size="sm"
            onClick={() => { if (shown === "new") dismissOrders(list.map((order) => order.tag)); setView(null); }}>{t.hide}</Button>
        </div>
        <ul className="grid min-h-0 gap-2 overflow-y-auto overscroll-contain p-3">
          {list.map((order) => (
            <li key={order.tag} className="grid min-w-0 gap-2 rounded-lg bg-muted/60 p-3">
              <div className="flex items-baseline justify-between gap-3">
                <p className="min-w-0 break-words font-semibold">{title(order)}</p>
                <span className="shrink-0 text-xs text-muted-foreground" dir="ltr">{time(order.at)}</span>
              </div>
              <OrderBody order={order} locale={locale} />
              <Button type="button" size="touch" className="justify-self-start" onClick={() => {
                if (shown === "new") { open(order); return; }
                setView(null);
                if (order.url) navigate(order.url);
              }}>
                {!order.url ? t.gotIt : linesOf(order)?.stamp ? t.openStamp : t.open}
              </Button>
            </li>
          ))}
        </ul>
        {history || (shown === "new" && state.handled.length) || (shown === "earlier" && state.orders.length) ? (
          <div className="flex shrink-0 flex-wrap gap-2 border-t p-2">
            {shown === "new" && state.handled.length > 0 && <Button type="button" variant="ghost" size="sm" onClick={() => setView("earlier")}>{t.earlier(state.handled.length)}</Button>}
            {shown === "earlier" && state.orders.length > 0 && <Button type="button" variant="ghost" size="sm" onClick={() => setView("new")}>{t.backToNew}</Button>}
            {history && <Button type="button" variant="ghost" size="sm" onClick={() => { setView(null); navigate(history); }}>{t.history}</Button>}
          </div>
        ) : null}
      </div>
    );
  }

  if (!state.armed) {
    return (
      <div role="status" dir={dir}
        className="fixed inset-x-3 top-3 z-[90] flex items-center justify-between gap-3 rounded-xl border bg-amber-100 p-3 text-amber-950 shadow-lg"
        style={{ marginTop: "env(safe-area-inset-top)" }}>
        <p className="text-sm">{t.paused}</p>
        <Button type="button" size="touch" onClick={() => void turnCounterRingOn()}>{t.resume}</Button>
      </div>
    );
  }
  if (state.handled.length) {
    return (
      <Button type="button" variant="outline" size="sm" dir={dir} className="fixed bottom-3 end-3 z-[90] shadow-lg"
        style={{ marginBottom: "env(safe-area-inset-bottom)" }} onClick={() => setView("earlier")}>
        {t.earlier(state.handled.length)}
      </Button>
    );
  }
  return null;
}
