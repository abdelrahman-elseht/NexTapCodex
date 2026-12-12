// Counter mode on screen: the full-screen ringing view with one big tap target, the list of orders that rang, and a bar
// after the app reopens (sound needs a new tap each time the app is opened). Loaded by the workspace only on phones that
// turned counter mode on (flag.ts). Opening an order uses the same `#order=` card as a notification tap.
import { useNavigate } from "react-router-dom";
import { Button } from "@/apps/shared/components/ui/button";
import { ringCopy } from "./copy";
import { dismissOrders, retrySound, silence, turnCounterRingOn, useCounterRing, type CounterOrder } from "./store";

export default function CounterRingHost({ locale }: { locale: "en" | "ar" }) {
  const state = useCounterRing();
  const navigate = useNavigate();
  const t = ringCopy[locale];
  if (!state.wanted) return null;

  const open = (order: CounterOrder) => {
    silence();
    dismissOrders([order.tag]);
    if (order.url) navigate(order.url);
  };

  if (state.ringing && state.orders.length) {
    const [latest] = state.orders;
    const single = state.orders.length === 1;
    return (
      <div role="alertdialog" aria-modal="true" aria-labelledby="counter-ring-title" dir={locale === "ar" ? "rtl" : "ltr"}
        className="fixed inset-0 z-[100] flex flex-col bg-red-600 p-5 text-white"
        style={{ paddingTop: "max(1.25rem, env(safe-area-inset-top))", paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))" }}>
        <button type="button" onClick={() => (single ? open(latest!) : silence())}
          className="flex flex-1 flex-col items-center justify-center gap-4 rounded-2xl text-center outline-none focus-visible:ring-4 focus-visible:ring-white/70">
          <span id="counter-ring-title" className="text-4xl font-bold leading-tight">
            {single ? (latest!.test ? t.test : latest!.title || t.newOrder) : t.orders(state.orders.length)}
          </span>
          {single && latest!.body && <span className="max-w-md text-lg opacity-90">{latest!.body}</span>}
          <span className="mt-4 rounded-full bg-white px-10 py-5 text-2xl font-bold text-red-700 shadow-lg">{single ? t.gotIt : t.stop}</span>
        </button>
        {state.blocked && (
          <button type="button" onClick={() => void retrySound()} className="mt-3 text-base underline">{t.tapForSound}</button>
        )}
      </div>
    );
  }

  if (state.orders.length) {
    return (
      <div role="region" aria-label={t.orders(state.orders.length)} dir={locale === "ar" ? "rtl" : "ltr"}
        className="fixed inset-x-3 bottom-3 z-[90] grid max-h-[60vh] gap-2 overflow-y-auto rounded-xl border bg-card p-3 shadow-xl"
        style={{ marginBottom: "env(safe-area-inset-bottom)" }}>
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold">{t.orders(state.orders.length)}</p>
          <Button type="button" variant="ghost" size="sm" onClick={() => dismissOrders(state.orders.map((o) => o.tag))}>{t.done}</Button>
        </div>
        <ul className="grid gap-2">
          {state.orders.map((order) => (
            <li key={order.tag} className="flex items-center justify-between gap-3 rounded-lg bg-muted/60 p-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{order.test ? t.test : order.title || t.newOrder}</p>
                {order.body && <p className="truncate text-xs text-muted-foreground">{order.body}</p>}
              </div>
              <Button type="button" size="touch" onClick={() => open(order)}>{order.url ? t.open : t.gotIt}</Button>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (!state.armed) {
    return (
      <div role="status" dir={locale === "ar" ? "rtl" : "ltr"}
        className="fixed inset-x-3 top-3 z-[90] flex items-center justify-between gap-3 rounded-xl border bg-amber-100 p-3 text-amber-950 shadow-lg"
        style={{ marginTop: "env(safe-area-inset-top)" }}>
        <p className="text-sm">{t.paused}</p>
        <Button type="button" size="touch" onClick={() => void turnCounterRingOn()}>{t.resume}</Button>
      </div>
    );
  }
  return null;
}
