// The ring on a cashier phone: the full red screen. One new order is shown large with "Confirm order" (held for Undo like
// every answer, screens/counter/orders/) and "Later", which leaves it in New and stops the sound; several are counted, with
// one button to the list. An order that needs a person first (flagged, a repeat, a group) only opens. The owner's own phone
// keeps counter-ring-host.tsx's ring.
import { useEffect, useRef, useSyncExternalStore } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { OrderWarnings } from "../screens/order-card-parts";
import { OrderLines, orderHeading, orderMoney } from "../screens/order-lines";
import { answerOrder, answers } from "../screens/counter/orders/answers";
import { sessionState, subscribeSession } from "../screens/counter/orders/session";
import { askToShow } from "../screens/counter/orders/show";
import { linesOf } from "../screens/counter/orders/tabs";
import { masked } from "../screens/counter/orders/words";
import { cashierLines, useWholeOrder } from "../screens/whole-order";
import { ringCopy } from "./copy";
import { isLate, useLateMinutes, useLateTick } from "./late";
import { LateBadge } from "./late-badge";
import { dismissOrders, queueOf, retrySound, silence, useCounterRing, type CounterOrder } from "./store";
import { TapGate } from "./tap-gate";

/** A tap meant for what was on screen before the ring covered it is not an answer. */
const SETTLE_MS = 400;
const big = "shrink-0 rounded-2xl px-6 py-4 text-2xl font-bold outline-none focus-visible:ring-4 focus-visible:ring-white/70";

export default function CashierRing({ locale }: { locale: "en" | "ar" }) {
  const state = useCounterRing();
  const holding = useSyncExternalStore(answers.subscribe, answers.get, answers.get);
  const { staff } = useSyncExternalStore(subscribeSession, sessionState, sessionState);
  const navigate = useNavigate();
  const location = useLocation();
  const minutesOf = useLateMinutes(state.orders.map((order) => order.url));
  useLateTick(state.orders, minutesOf);
  const onItsWay = new Set([holding.held, ...holding.sending].map((item) => item?.id));
  const queue = queueOf(state.orders).filter((order) => !onItsWay.has(linesOf(order)?.id ?? ""));
  const shown = Boolean(state.wanted && state.ringing && queue.length);
  const since = useRef(0);
  useEffect(() => { if (shown) since.current = Date.now(); }, [shown]);
  const lone = shown && queue.length === 1 ? linesOf(queue[0]!) : null;
  const under = lone ? /^\/owner\/businesses\/[^/]+\/pages\/[^/#]+\//.exec(queue[0]!.url ?? "")?.[0] : undefined;
  // an order too big for its notification is read in full while it rings (signed-in cashiers; others see what arrived)
  const whole = useWholeOrder(lone, staff && under ? cashierLines(`${under}counter`) : undefined);
  if (!state.wanted) return null;
  if (!shown) return state.armed ? null : <TapGate locale={locale} waiting={queue.length} />;

  const ar = locale === "ar", t = ringCopy[locale];
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const order: CounterOrder = queue[0]!;
  const single = queue.length === 1;
  const lines = single ? linesOf(order) : null;
  const page = order.url ? /^\/owner\/businesses\/[^/]+\/pages\/[^/#]+\//.exec(order.url)?.[0] : undefined;
  // confirming needs a signed-in cashier; before that the order only opens, and waits
  const quick = Boolean(staff && page && lines?.id && !order.test && !lines.cancelled && !lines.repeat && !lines.flagged && !lines.groupStamps);
  const stamp = staff?.loyalty && lines?.stamp ? {} : undefined;
  const settled = () => Date.now() - since.current >= SETTLE_MS;
  const open = (key?: string) => {
    silence();
    if (/\/help(\/|$)/.test(location.pathname)) navigate("/owner/");
    askToShow(key);
  };
  const confirm = () => {
    if (!settled() || !lines) return;
    answerOrder("done", { base: `${page}counter`, order: lines, stamp, group: 0, phone: "" });
    open();
  };
  const stopRinging = () => { if (settled()) { dismissOrders([order.tag]); silence(); } };
  const total = lines?.prices ? orderMoney(lines.prices.total, lines.prices.currency, locale) : "";
  return (
    <div role="alertdialog" aria-modal="true" aria-labelledby="counter-ring-title" dir={ar ? "rtl" : "ltr"}
      className="fixed inset-0 z-[100] flex flex-col gap-4 bg-red-600 p-5 text-white"
      style={{ paddingTop: "max(1.25rem, env(safe-area-inset-top))", paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))" }}>
      <p id="counter-ring-title" className="text-center text-3xl font-bold leading-tight">{single ? t.newOrder : t.orders(queue.length)}</p>
      {single ? (
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain" data-testid="counter-ring-lines">
          <div className="mx-auto grid max-w-md content-start gap-3 rounded-2xl bg-white/10 p-4">
            <p className="flex flex-wrap items-center gap-2 text-2xl font-bold break-words">
              {isLate(order, minutesOf(order.url)) && <LateBadge locale={locale} onRed />}
              {lines ? orderHeading(lines, locale) : order.test ? t.test : order.title || t.newOrder}
            </p>
            {lines ? <>
              <OrderLines order={whole ?? lines} locale={locale} large onRed money={false} />
              <div className="grid gap-2 text-amber-950"><OrderWarnings order={lines} ar={ar} /></div>
              {quick && stamp && lines.phone && <p className="text-base">{tr("Also adds 1 stamp to ", "يضيف أيضًا ختمًا إلى ")}<span dir="ltr">{masked(lines.phone)}</span></p>}
              {quick && staff?.loyalty && lines.stampByPhone && <p className="text-base">{tr("You can add the stamp after, in Making.", "يمكنك إضافة الختم بعد ذلك من قيد التحضير.")}</p>}
            </> : order.body && <p className="text-xl break-words whitespace-pre-line">{order.body}</p>}
          </div>
        </div>
      ) : <div className="flex-1" />}
      <div className="mx-auto grid w-full max-w-md gap-3">
        {!single ? (
          <button type="button" className={`${big} bg-white text-red-700 shadow-lg`} data-testid="ring-see" onClick={() => { if (settled()) open(); }}>{tr("See the orders", "اعرض الطلبات")}</button>
        ) : quick ? <>
          <button type="button" className={`${big} bg-white text-red-700 shadow-lg`} data-testid="ring-confirm" onClick={confirm}>
            {tr("Confirm order", "تأكيد الطلب")}{total && <> · <bdi>{total}</bdi></>}
          </button>
          <button type="button" className={`${big} border-2 border-white text-xl`} data-testid="ring-later" onClick={() => { if (settled()) silence(); }}>{tr("Later", "لاحقًا")}</button>
        </> : !lines?.id || order.test ? (
          <button type="button" className={`${big} bg-white text-red-700 shadow-lg`} data-testid="ring-stop" onClick={stopRinging}>{t.stop}</button>
        ) : <>
          <button type="button" className={`${big} bg-white text-red-700 shadow-lg`} data-testid="ring-open" onClick={() => { if (settled()) open(lines.id); }}>{tr("Open order", "فتح الطلب")}</button>
          <button type="button" className={`${big} border-2 border-white text-xl`} data-testid="ring-later" onClick={() => { if (settled()) silence(); }}>{tr("Later", "لاحقًا")}</button>
        </>}
        {state.blocked && <button type="button" onClick={() => void retrySound()} className="min-h-11 text-base underline">{t.tapForSound}</button>}
      </div>
    </div>
  );
}
