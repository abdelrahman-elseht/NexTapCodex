// The ring on a cashier phone: the full red screen, where new orders are confirmed one after another
// (docs/specs/ui-refactor/CASHIER.md "Ring"). The oldest is open and the others are a line each; a line opens its order; after
// Confirm (held for Undo like every answer, screens/counter/orders/) the next opens by itself. An order is never confirmed by
// mistake: the open one stays put when another arrives, and the main button rests a second whenever it comes to mean another
// order. An order that needs a person first (flagged, a repeat) only opens in New. A group order says how many friends Confirm
// stamps too, with a way to New to stamp fewer. The first press stops the sound;
// it rings again if orders still wait after a quiet while. No request of its own beyond New's: the rest of an order too big
// for its notification is read while it is open. One the guest cancelled while it rang says so where Confirm was, until a
// press goes on. The owner's own phone keeps counter-ring-host.tsx's ring.
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { OrderWarnings } from "../screens/order-card-parts";
import { orderMoney } from "../screens/order-lines";
import { useGiftedOrder } from "../order-gift/store";
import { answerOrder, answers } from "../screens/counter/orders/answers";
import { friendsText } from "../screens/order-stamp";
import { noticeText } from "../screens/counter/orders/notice-text";
import { sessionState, subscribeSession } from "../screens/counter/orders/session";
import { askToShow } from "../screens/counter/orders/show";
import { keyOf, linesOf } from "../screens/counter/orders/tabs";
import { masked, placeName, problemText } from "../screens/counter/orders/words";
import { cashierLines, useWholeOrder } from "../screens/whole-order";
import { ringCopy } from "./copy";
import { isLate, useLateMinutes, useLateTick } from "./late";
import { placeOf, RingLines, RingOrder } from "./ring-order";
import { ringKind, ringQueue } from "./ring-queue";
import { dismissOrders, forgetCalledOff, hush, retrySound, ringAgain, silence, useCounterRing, type CounterOrder } from "./store";
import { TapGate } from "./tap-gate";

/** A tap meant for what was on screen before the ring covered it is not an answer. */
const SETTLE_MS = 400;
/** How long the main button rests as another order opens, so a double press never answers the next one. */
const REST_MS = 1000;
/** Orders still waiting with nothing pressed this long ring again. */
export const RING_AGAIN_MS = 20_000;
/** After the screen closes, the second tap of a double tap must not land on what was under it. */
const SHIELD_MS = 600;
const press = "w-full shrink-0 rounded-2xl px-4 font-bold outline-none focus-visible:ring-4 focus-visible:ring-white";

/** Starts at rest each time it is mounted: the screen gives it a new key for each order it comes to answer. */
function MainButton({ testId, onPress, children }: { testId: string; onPress: () => void; children: ReactNode }) {
  const [resting, setResting] = useState(true);
  useEffect(() => { const timer = setTimeout(() => setResting(false), REST_MS); return () => clearTimeout(timer); }, []);
  return (
    <button type="button" data-testid={testId} disabled={resting} onClick={onPress}
      className={`${press} relative grid min-h-[4.5rem] content-center overflow-hidden bg-neutral-950 py-2 text-2xl text-white shadow-lg disabled:opacity-55 [@media(max-height:700px)]:min-h-14 [@media(max-height:700px)]:py-1 [@media(max-height:700px)]:text-xl`}>
      {children}
      {resting && <span aria-hidden="true" className="nx-lock absolute inset-x-0 bottom-0 h-1 bg-white" />}
    </button>
  );
}

export default function CashierRing({ locale }: { locale: "en" | "ar" }) {
  const state = useCounterRing();
  const holding = useSyncExternalStore(answers.subscribe, answers.get, answers.get);
  const { staff, records, notices } = useSyncExternalStore(subscribeSession, sessionState, sessionState);
  const navigate = useNavigate();
  const location = useLocation();
  const minutesOf = useLateMinutes(state.orders.map((order) => order.url));
  useLateTick(state.orders, minutesOf);
  const queue = ringQueue(state.orders, holding, records, state.calledOff);
  const calledOff = new Set(state.calledOff.map((order) => order.tag));
  // a cancelled order keeps the screen up after the sound stopped for want of anything to answer
  const up = state.wanted && (state.ringing || state.calledOff.length > 0);
  const shown = Boolean(up && queue.length);

  const [picked, setPicked] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  /** When the last press was, while the sound is stopped and the screen stays; 0 while it rings. */
  const [quiet, setQuiet] = useState(0);
  /** The newest notice there was as the screen came up: only later ones are said on it. */
  const [after, setAfter] = useState<number | null>(null);
  const open: CounterOrder | null = shown ? queue.find((order) => order.tag === picked) ?? queue[0]! : null;
  // the order on screen stays there: another that arrives, older or newer, never takes its place
  if (open && picked !== open.tag) setPicked(open.tag);
  if (shown && after === null) setAfter(notices.reduce((newest, notice) => Math.max(newest, notice.n), 0));
  if (!shown && (picked !== null || all || quiet || after !== null)) { setPicked(null); setAll(false); setQuiet(0); setAfter(null); }

  const since = useRef(0);
  const was = useRef(false);
  const [shield, setShield] = useState(false);
  useLayoutEffect(() => {
    const closed = was.current && !shown;
    was.current = shown;
    if (shown) { since.current = Date.now(); setShield(false); }
    if (!closed) return;
    setShield(true);
    const timer = setTimeout(() => setShield(false), SHIELD_MS);
    return () => clearTimeout(timer);
  }, [shown]);
  // nothing left to answer (the last was confirmed, or another phone answered it): the screen is done
  useEffect(() => { if (up && !queue.length) silence(); }, [up, queue.length]);
  useEffect(() => {
    if (!shown || !quiet) return;
    const timer = setTimeout(() => {
      if (document.visibilityState === "hidden") { setQuiet(Date.now()); return; }
      setQuiet(0);
      void ringAgain();
    }, RING_AGAIN_MS);
    return () => clearTimeout(timer);
  }, [shown, quiet]);

  const lines = open ? linesOf(open) : null;
  const page = open?.url ? /^\/owner\/businesses\/[^/]+\/pages\/[^/#]+\//.exec(open.url)?.[0] : undefined;
  // an order too big for its notification is read in full while it is open (signed-in cashiers; others see what arrived)
  const full = useWholeOrder(lines, staff && page ? cashierLines(`${page}counter`) : undefined);
  // another phone may put the customer's gift on it before it is confirmed
  const whole = useGiftedOrder(full);
  if (!state.wanted) return null;
  if (!open) return shield ? <div className="fixed inset-0 z-[100]" data-testid="ring-shield" />
    : state.armed ? null : <TapGate locale={locale} waiting={queue.length} />;

  const ar = locale === "ar", t = ringCopy[locale];
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const failedOf = (order: CounterOrder) => { const id = linesOf(order)?.id; return id ? holding.failed.find((item) => item.id === id) : undefined; };
  const warningOf = (order: CounterOrder) => {
    if (calledOff.has(order.tag)) return tr("Cancelled", "ملغي");
    const failed = failedOf(order);
    return failed && problemText(failed.problem, ar);
  };
  const draft = lines ? records.get(keyOf(lines)) : undefined;
  const cancelled = calledOff.has(open.tag);
  const kind = cancelled ? "cancelled" : ringKind(open, lines, { signedIn: Boolean(staff && page), gone: failedOf(open)?.problem === "gone", typed: Boolean(draft?.phone), loyalty: Boolean(staff?.loyalty) });
  const live = queue.filter((order) => !calledOff.has(order.tag)).length;
  const others = queue.filter((order) => order.tag !== open.tag);
  // the friends in a group order: everyone with a number, or as many as were left in New
  const friends = draft?.group ?? lines?.groupStamps ?? 0;
  const stamp = staff?.loyalty && lines?.stamp ? friends > 0 ? { group: friends } : {} : undefined;
  const settled = () => Date.now() - since.current >= SETTLE_MS;
  const stopSound = () => { hush(); setQuiet(Date.now()); };
  const touched = () => { if (quiet) setQuiet(Date.now()); };
  const leave = (key?: string) => {
    silence();
    if (/\/help(\/|$)/.test(location.pathname)) navigate("/owner/");
    askToShow(key);
  };
  const confirm = () => {
    if (!lines?.id) return;
    if (!answerOrder("done", { base: `${page}counter`, order: lines, stamp, group: friends, phone: "" })) {
      // its answer was taken already (the same order delivered again): there is nothing to ask
      dismissOrders([open.tag]);
      return;
    }
    if (!others.length) { leave(); return; }
    stopSound();
    setPicked(null);
  };
  const undo = () => {
    const back = answers.undo();
    if (!back) return;
    setPicked([...state.orders, ...state.calledOff].find((order) => order.tag.endsWith(back.id))?.tag ?? null);
    stopSound();
  };
  const pick = (tag: string) => { if (!settled()) return; stopSound(); setPicked(tag); };
  const stopRinging = () => { dismissOrders([open.tag]); if (others.length) stopSound(); else silence(); };
  const later = () => { if (settled()) silence(); };
  const next = () => {
    forgetCalledOff(open.tag);
    if (!others.length) { silence(); return; }
    stopSound();
    setPicked(null);
  };

  const total = whole?.prices ? orderMoney(whole.prices.total, whole.prices.currency, locale) : "";
  const confirmLabel = !lines ? "" : lines.mode === "delivery" ? tr("Confirm delivery", "تأكيد طلب التوصيل")
    : lines.mode === "pickup" ? tr("Confirm pickup", "تأكيد طلب الاستلام") : tr(`Confirm ${placeOf(lines, locale)}`, `تأكيد ${placeOf(lines, locale)}`);
  const held = holding.held;
  // a plain "Stamped" is not news here, unless it says the customer now has a free item (loyalty) to be given
  const news = after === null ? undefined : [...notices].reverse().find((notice) => notice.n > after && notice.kind !== "ready" && notice.kind !== "cancelled"
    && (notice.kind !== "stamped" || notice.card.rewardsReady > 0));
  const bar = "shrink-0 rounded-xl bg-neutral-950 px-4 text-base font-semibold text-white";
  return (
    <div role="alertdialog" aria-modal="true" aria-labelledby="counter-ring-title" dir={ar ? "rtl" : "ltr"} onPointerDownCapture={touched} onKeyDownCapture={touched}
      className="fixed inset-0 z-[100] flex flex-col gap-3 bg-red-600 px-4 text-white [@media(max-height:700px)]:gap-2"
      style={{ paddingTop: "max(0.75rem, env(safe-area-inset-top))", paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}>
      <p id="counter-ring-title" className="shrink-0 text-center text-3xl leading-tight font-bold [@media(max-height:700px)]:text-2xl">{live === 0 ? tr("Order cancelled", "طلب ملغي") : live === 1 ? t.newOrder : t.orders(live)}</p>
      <div className="mx-auto flex min-h-0 w-full max-w-md flex-1 flex-col gap-3 overflow-y-auto [@media(max-height:700px)]:gap-2">
        {held && (
          <div key={held.id} className={`${bar} relative flex min-h-12 items-center justify-between gap-3 overflow-hidden pe-1`} data-testid="ring-undo-bar">
            <span className="min-w-0 py-2 break-words" role="status">✓ {held.action === "done"
              ? tr(`${placeName(held.payload.order, locale)} confirmed`, `تم تأكيد ${placeName(held.payload.order, locale)}`)
              : tr(`${placeName(held.payload.order, locale)} ignored`, `تم تجاهل ${placeName(held.payload.order, locale)}`)}</span>
            <button type="button" className="min-h-11 min-w-16 shrink-0 rounded-lg px-3 text-lg font-bold underline underline-offset-4 outline-none focus-visible:ring-4 focus-visible:ring-white" data-testid="ring-undo" onClick={undo}>
              {tr("Undo", "تراجع")}</button>
            <span aria-hidden="true" className="nx-hold absolute inset-x-0 bottom-0 h-1 bg-white" />
          </div>
        )}
        {news && <p key={news.n} className={`${bar} py-2`} role="alert" data-testid="ring-notice">{noticeText(news, ar)}</p>}
        <RingOrder key={open.tag} order={open} lines={whole} locale={locale} late={!cancelled && isLate(open, minutesOf(open.url))} warning={cancelled ? undefined : warningOf(open)}
          before={lines && (lines.repeat || lines.flagged || lines.gift === "missed") ? <div data-ring-part className="grid gap-2 [&_p]:text-base [&_p]:font-semibold"><OrderWarnings order={lines} ar={ar} /></div> : undefined}>
          {kind === "confirm" && stamp && lines?.phone && <div data-ring-part className="flex flex-wrap items-center gap-x-3 text-lg font-semibold">
            <p>{tr("Also adds 1 stamp to ", "يضيف أيضًا ختمًا إلى ")}<span dir="ltr">{masked(lines.phone)}</span>{friendsText(friends, ar)}</p>
            {lines.groupStamps && <button type="button" data-testid="ring-friends" className="min-h-11 rounded-lg px-1 underline underline-offset-4 outline-none focus-visible:ring-4 focus-visible:ring-white"
              onClick={() => { if (settled()) leave(lines.id); }}>{tr("Change", "تغيير")}</button>}
          </div>}
          {kind === "confirm" && staff?.loyalty && lines?.stampByPhone && <p data-ring-part className="text-lg font-semibold">{tr("You can add the stamp after, in Making.", "يمكنك إضافة الختم بعد ذلك من قيد التحضير.")}</p>}
        </RingOrder>
        {others.length > 0 && <RingLines orders={others} locale={locale} all={all} warningOf={warningOf} onPick={pick}
          onAll={() => { if (!settled()) return; stopSound(); setAll(true); }} />}
      </div>
      <div className="mx-auto grid w-full max-w-md shrink-0 gap-2">
        {state.blocked && <button type="button" onClick={() => void retrySound()} className="min-h-11 text-base underline">{t.tapForSound}</button>}
        {kind === "cancelled" ? (
          <>
            <p role="alert" className="rounded-2xl bg-white px-4 py-3 text-center text-2xl leading-tight font-extrabold text-red-700 [@media(max-height:700px)]:py-2 [@media(max-height:700px)]:text-xl" data-testid="ring-cancelled">
              {tr("The customer cancelled this order", "ألغى العميل هذا الطلب")}</p>
            <MainButton key={`${open.tag}:cancelled`} testId="ring-next" onPress={next}>{others.length ? tr("Next order", "الطلب التالي") : tr("Close", "إغلاق")}</MainButton>
          </>
        ) : kind === "confirm" ? (
          <MainButton key={`${open.tag}:confirm`} testId="ring-confirm" onPress={confirm}>
            <span>{confirmLabel}</span>{total && <bdi className="text-lg [@media(max-height:700px)]:text-base">{total}</bdi>}
          </MainButton>
        ) : kind === "open" ? (
          <MainButton key={`${open.tag}:open`} testId="ring-open" onPress={() => leave(lines?.id)}>{tr("Open order", "فتح الطلب")}</MainButton>
        ) : (
          <MainButton key={`${open.tag}:stop`} testId="ring-stop" onPress={stopRinging}>{t.stop}</MainButton>
        )}
        {kind !== "cancelled" && (kind !== "stop" || others.length > 0) && (
          <button type="button" className={`${press} min-h-14 border-2 border-white text-xl [@media(max-height:700px)]:min-h-11 [@media(max-height:700px)]:text-lg`} data-testid="ring-later" onClick={later}>{tr("Later", "لاحقًا")}</button>
        )}
      </div>
    </div>
  );
}
