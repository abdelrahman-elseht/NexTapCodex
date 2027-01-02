// The signed-in cashier's screen: Orders, Stamps and More behind the bottom bar, the header's ring state, and Help over
// them. It keeps what was typed on each page while another is looked at. Held answers go out on every page change and on
// sign out (orders/answers.ts). An order opened from its notification (#order=) opens in its tab.
import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { HelpLauncher, startLesson, startTour } from "../../help/launcher";
import { queueOf, useCounterRing } from "../../counter-ring/store";
import { StartCards } from "../../later/start-cards";
import { useLater } from "../../later/use-later";
import { useCashierUnrung } from "../../unrung/cashier";
import { readPagerOrder, type PagerOrder } from "../pager-order";
import { BottomBar, type Page } from "./bottom-bar";
import { counterBase, counterCall, showingCashier, type CounterState, type Lock } from "./counter-api";
import { canScanFreeCodes } from "./free-code-scan";
import { CashierHeader } from "./header";
import { MorePage, type MoreSection } from "./more-page";
import { OrderCodeScan } from "./order-code-scan";
import { answers } from "./orders/answers";
import { OrdersPage, type OrdersView } from "./orders/orders-page";
import { setStaff } from "./orders/session";
import { onAskToShow } from "./orders/show";
import { serious } from "./orders/notice-text";
import { keyOf, shownAsLinked } from "./orders/tabs";
import { useOrders } from "./orders/use-orders";
import { SoldOutToast } from "./sold-out-page";
import { StampsPage } from "./stamps-page";
import { StatusLines } from "./status-lines";
import { useAlerts } from "./use-alerts";
import { useSoldOut } from "./use-sold-out";
import { useStamps } from "./use-stamps";
import { useStops } from "./use-stops";

const CashierHelp = lazy(() => import("../help/counter"));
const ExamplesPage = lazy(() => import("./examples/page"));
const EXAMPLES = "/owner/help/examples";

export type CashierWorkProps = {
  ar: boolean; setLocale: (value: "en" | "ar") => void; lock: Extract<Lock, { locked: true; otherAccount?: undefined }>; state: CounterState;
  /** The Help topic on screen ("" the list), or null when Help is closed. */ help: string | null;
  /** `chosen`: the cashier pressed "Change cashier"; otherwise the Worker said the sign-in is over. */
  onSignedOut: (chosen?: boolean) => void; onLeave: () => void;
};

export function CashierWork({ ar, setLocale, lock, state, help, onSignedOut, onLeave }: CashierWorkProps) {
  const base = counterBase(lock), pageId = lock.pageId;
  const locale = ar ? "ar" : "en";
  const location = useLocation();
  const navigate = useNavigate();
  const ring = useCounterRing();
  const [page, setPage] = useState<Page>("orders");
  const [section, setSection] = useState<MoreSection | null>(null);
  const [view, setView] = useState<OrdersView>({ tab: null, open: {} });
  const [linked, setLinked] = useState<{ order: PagerOrder; at: number } | null>(null);
  const [show, setShow] = useState<string | null>(null);
  const loyalty = state.loyalty !== false;
  const signedInId = state.signedIn?.id ?? "";

  const { alerts, turnOn } = useAlerts(lock, state);
  // booked orders: the Later tab, and "Time to start" above every page
  const laterCalls = useMemo(() => ({ pageId, read: async () => { const answer = await counterCall<unknown>(`${base}/orders/later`, undefined, "GET"); return answer.ok ? answer.data : null; },
    start: async (orderId: string) => { const answer = await counterCall<unknown>(`${base}/orders/${encodeURIComponent(orderId)}`, { action: "start" }, "POST", true); return answer.ok ? null : answer.error; } }), [base, pageId]);
  const later = useLater(laterCalls, { rings: true });
  const stops = useStops(base, onSignedOut, `${page} ${section}`);
  const orders = useOrders({ base, pageId, linked });
  const soldOut = useSoldOut(base, page === "more" && help === null, onSignedOut);
  // only while it is still in that tab: an order whose answer moved it away is no longer on screen
  const openEntry = view.tab ? orders.tabs[view.tab].find((entry) => entry.key === view.open[view.tab!]) : undefined;
  const stamps = useStamps({ ar, base, state, order: openEntry?.order, onSignedOut });

  const go = (next: Page, unfold: MoreSection | null = null) => {
    if (next !== page) { void answers.flush(); stamps.setScanning(false); window.scrollTo?.(0, 0); }
    setPage(next);
    setSection(unfold);
  };
  const showOrder = (key: string) => {
    go("orders");
    if (!key) return;
    const opened = shownAsLinked(orders.entries, key, Date.now());
    if (opened) setLinked(opened);
    setShow(key);
  };

  // a held answer leaves while this screen still counts as the cashier's
  useEffect(() => { setStaff({ loyalty }); showingCashier(true); return () => { setStaff(null); void answers.flush(); showingCashier(false); }; }, [loyalty]);
  useEffect(() => onAskToShow((key) => { setPage("orders"); if (key) setShow(key); else setView((last) => ({ tab: "new", open: last.open })); }), []);
  // The order a notification opened; its details leave the address, so the same notification can open it again.
  useEffect(() => {
    const order = readPagerOrder(location.hash);
    if (!order) return;
    setLinked({ order, at: Date.now() });
    setShow(keyOf(order));
    setPage("orders");
    navigate(location.pathname + location.search, { replace: true });
  }, [location.hash]);
  // the sign-in ended under a held answer: ask the phone who is signed in. Not for one left from before this sign-in.
  const refused = orders.holding.failed.filter((item) => item.problem === "signed_out").length;
  const refusedBefore = useRef(refused);
  useEffect(() => {
    if (refused > refusedBefore.current) onSignedOut();
    refusedBefore.current = refused;
  }, [refused]);

  const signOut = async () => {
    await answers.flush();
    await counterCall(base + "/sign-out", {});
    onSignedOut(true);
  };
  const tables = state.signedIn?.tables;
  const manager = state.cashiers.some((one) => one.id === signedInId && one.role === "manager");
  const place = { base, ar, manager, pageTitle: state.pageTitle, guestPage: state.pageUrl, loyalty, onSignedOut };
  const helping = help !== null;
  // the example orders (examples/): their list, or one case, which has a tour
  const example = /^example(?:s|-(.+))$/.exec(help ?? ""), exampleId = example?.[1];
  const [finished, setFinished] = useState<{ id: string; n: number } | null>(null);
  // orders that rang no phone (docs/specs/ui-refactor/UNRUNG_ORDERS.md)
  const unrung = useCashierUnrung({ ar, base, orders, alerts, turnOn, onLater: later.heard, hold: helping || ring.calledOff.length > 0 || (ring.ringing && queueOf(ring.orders).length > 0),
    onAllow: () => go("more", "alerts"), onSee: () => { go("orders"); setView((last) => ({ tab: "new", open: last.open })); } });
  // an order that rings or waits always wins over Help; a tour, which blocks every tap, also gives way to whatever on the
  // page waits for a press: Undo, Try again, Show, "Start making"
  const aside = ring.orders.length > 0 || (ring.wanted && !ring.armed) || (helping && !exampleId);
  const pressing = orders.tabs.new.length > 0 || ring.calledOff.length > 0 || later.due.length > 0 || Boolean(unrung.line) || Boolean(soldOut.toast)
    || Boolean(orders.holding.held) || orders.holding.failed.length > 0 || orders.session.notices.some(serious);
  // nobody may take a made-up order for a real one: the examples close at once, and the real Orders page shows
  const waiting = ring.orders.length > 0 || pressing;
  useLayoutEffect(() => {
    if (!example || !waiting) return;
    go("orders");
    if (ring.orders.length || orders.tabs.new.length) setView((last) => ({ tab: "new", open: last.open }));
    navigate("/owner/", { replace: true });
  }, [Boolean(example), waiting]);
  const openHelp = () => navigate("/owner/help");
  // the page on view, as the tours name it: Sold out today is a page of its own, so opening it ends the tour of More
  const screen = exampleId ? `counter-example-${exampleId}` : `counter-${helping ? "help" : page === "more" && section === "sold-out" ? "sold-out" : page}`;
  const showPage = () => { if (!aside && !pressing) startTour(screen); else openHelp(); };

  return (
    <>
      <style>{"html{scroll-padding-bottom:12rem}"}</style>
      <CashierHeader ar={ar} name={state.signedIn?.name} place={state.pageTitle} label={state.label} tables={tables} alerts={alerts} onState={() => go("more", "alerts")} onHelp={helping && !exampleId ? undefined : showPage} />
      <main className="mx-auto w-full max-w-md px-4 pt-3 pb-6 min-[900px]:max-w-4xl">
        <StartCards due={later.due} now={later.now} ar={ar} onTouch={later.quiet} />
        {example ? (waiting ? null : (
          <Suspense fallback={<p className="text-sm text-muted-foreground">{ar ? "جارٍ التحميل…" : "Loading…"}</p>}>
            <ExamplesPage ar={ar} id={exampleId} stamps={loyalty && state.program.enabled} lateMinutes={orders.lateMinutes} manager={manager} pageTitle={state.pageTitle} finished={finished} />
          </Suspense>
        )) : helping ? (
          <Suspense fallback={<p className="text-sm text-muted-foreground">{ar ? "جارٍ التحميل…" : "Loading…"}</p>}>
            <CashierHelp locale={locale} topicId={help} examples={{ to: EXAMPLES, open: !waiting }}
              can={{ stamps: loyalty && state.program.enabled, manager, camera: canScanFreeCodes() }}
              onShow={(lesson) => { navigate("/owner/"); setPage(lesson.startsWith("counter-ring") || !loyalty ? "orders" : "stamps"); startLesson(lesson); }} />
          </Suspense>
        ) : page === "orders" ? (
          <OrdersPage orders={orders} place={place} view={view} setView={setView} show={show} onShown={() => setShow(null)} again={linked?.at ?? 0}
            notice={<StatusLines ar={ar} alerts={alerts} tables={tables} turnOn={turnOn} onAllow={() => go("more", "alerts")} stops={stops} onStops={() => go("more", "stops")} />}
            noAlerts={alerts === "off" || alerts === "failed" || alerts === "blocked" || alerts === "ios"}
            scan={<OrderCodeScan ar={ar} base={base} onSignedOut={onSignedOut} />} />
        ) : page === "stamps" && loyalty ? (
          <div className="mx-auto max-w-md"><StampsPage ar={ar} state={state} stamps={stamps} /></div>
        ) : (
          <div className="mx-auto max-w-md">
            <MorePage ar={ar} base={base} name={state.signedIn?.name ?? ""} alerts={alerts} turnOn={turnOn} stops={stops} open={section} onOpen={setSection}
              setLocale={setLocale} onHelp={openHelp} onSignOut={signOut} onLeave={onLeave} onSignedOut={onSignedOut} soldOut={soldOut} />
          </div>
        )}
      </main>
      {!helping && <BottomBar ar={ar} page={page} onPage={(next) => go(next)} stamps={loyalty} orders={orders} onShow={showOrder}
        onScreen={page === "orders" ? openEntry?.key : undefined}
        above={soldOut.toast ? <>{unrung.line}<SoldOutToast ar={ar} soldOut={soldOut} /></> : unrung.line} />}
      {unrung.window}
      <HelpLauncher businessId="counter" pageId={pageId} screen={screen} locale={locale} counter aside={aside} tourAside={pressing}
        onExamples={() => navigate(EXAMPLES)} onExampleDone={() => setFinished((last) => exampleId ? { id: exampleId, n: (last?.n ?? 0) + 1 } : last)} />
    </>
  );
}
