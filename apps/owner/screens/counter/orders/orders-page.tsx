// The cashier's Orders page: the New, Making, Ready and Later tabs, one open order and the others as rows (from 900 px, the list
// on one side and the open order on the other). The open order is pinned: a new order joins the list and never replaces it. One
// that leaves New with no press on this phone (answered on another) is replaced by one that cannot be answered for a moment.
// Ready ends with the orders the customer says they have, under their own heading; its count leaves them out (tabs.ts readyParts).
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/apps/shared/utils";
import { refreshBooked } from "../../../later/store";
import { answers } from "./answers";
import { closeEntry, NewOrder } from "./new-order";
import { MadeOrder } from "./made-order";
import { headingId } from "./open-parts";
import { OrderRow, useLeaving } from "./order-rows";
import type { Place } from "./requests";
import { readyParts, type Entry, type Tab } from "./tabs";
import type { Orders } from "./use-orders";
import { emptyNoAlerts, emptyText, pickedUpHeading, tabName, type Locale } from "./words";
import { CafeTimes } from "../../../order-history/cafe-times";

/** Kept by the screen above, so another page and back shows the same order. */
export type OrdersView = { tab: Tab | null; open: Partial<Record<Tab, string | undefined>> };
const TABS: Tab[] = ["new", "making", "ready", "later"];
const WIDE = "(min-width: 900px)";

function useWide() {
  const [wide, setWide] = useState(() => typeof window !== "undefined" && Boolean(window.matchMedia?.(WIDE).matches));
  useEffect(() => {
    const query = window.matchMedia?.(WIDE);
    if (!query) return;
    const change = () => setWide(query.matches);
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  }, []);
  return wide;
}

export function OrdersPage({ orders, place, view, setView, show, onShown, again, notice, scan, noAlerts }: {
  orders: Orders; place: Place; view: OrdersView; setView: (change: (view: OrdersView) => OrdersView) => void;
  /** An order to open (a notification, Undo, a line at the foot), until it is on screen. */ show: string | null; onShown: () => void;
  /** Changes when a notification is opened again, so the Worker is asked again. */ again: number;
  /** Lines above the tabs: alerts off, orders stopped. */ notice?: ReactNode; /** "Scan order", at the top of New. */ scan?: ReactNode;
  /** This phone has no alerts, so new orders may never reach it. */ noAlerts?: boolean;
}) {
  const { ar, base } = place, locale: Locale = ar ? "ar" : "en";
  const { tabs, ready, now, session } = orders;
  const tab: Tab = view.tab ?? (ready && !tabs.new.length && tabs.making.length ? "making" : "new");
  const wide = useWide();
  // the order on screen while it still waited: it stays where it is when the customer's "I got it" arrives (on a wide screen
  // the open order never moves)
  const held = useRef<string | undefined>(undefined);
  const parts = readyParts(tabs.ready, wide ? undefined : held.current);
  const list = tab === "ready" ? [...parts.waiting, ...parts.picked] : tabs[tab];
  const open: Entry | undefined = list.find((entry) => entry.key === view.open[tab])
    ?? list.find((entry) => entry.marks.state !== "cancelled") ?? list[0];
  held.current = tab === "ready" && open && (!open.marks.gotAt || open.key === held.current) ? open.key : undefined;

  const answered = useRef(false);
  // New's order on screen, and whether it took the place of one this phone did not press away
  const [shown, setShown] = useState<{ key?: string | undefined; moved: boolean }>({ moved: false });
  const inNew = ready && tab === "new" ? open?.key : undefined;
  if (inNew !== shown.key) {
    const own = answered.current || [orders.holding.held, ...orders.holding.sending].some((item) => item?.id === shown.key);
    setShown({ key: inNew, moved: Boolean(shown.key) && !own && !list.some((entry) => entry.key === shown.key) });
  }
  // pin what is on screen: a later arrival, or an older order coming back, never takes its place
  useEffect(() => {
    if (!ready) return;
    if (view.tab !== tab || view.open[tab] !== open?.key) setView((last) => ({ tab, open: { ...last.open, [tab]: open?.key } }));
  }, [ready, tab, open?.key, view.tab, view.open[tab]]);

  // an order asked for by name: its tab, that order open
  useEffect(() => {
    if (!show || !ready) return;
    const found = TABS.find((one) => tabs[one].some((entry) => entry.key === show));
    if (!found) return;
    setView((last) => ({ tab: found, open: { ...last.open, [found]: show } }));
    answered.current = true;
    onShown();
  }, [show, ready, tabs]);

  // after an answer the next open order takes the focus
  const onAnswered = () => { answered.current = true; };
  useEffect(() => {
    if (!answered.current || !open) return;
    const heading = document.getElementById(headingId(open.key));
    if (!heading) return;
    answered.current = false;
    heading.focus({ preventScroll: true });
    heading.scrollIntoView?.({ block: "nearest" });
  }, [open?.key, orders.holding]);

  const choose = (next: Tab) => {
    if (next === tab) return;
    void answers.flush();
    // Making, Ready and Later open again on what is due or waiting longest; New keeps what staff were on
    setView((last) => ({ tab: next, open: { new: last.open.new } }));
  };
  const onKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = TABS[(TABS.indexOf(tab) + (ar ? -step : step) + TABS.length) % TABS.length]!;
    choose(next);
    event.currentTarget.querySelector<HTMLElement>(`[data-tab="${next}"]`)?.focus();
  };
  const openOne = (key: string) => setView((last) => ({ tab, open: { ...last.open, [tab]: key } }));
  // the days after tomorrow's orders are read only when someone looks
  useEffect(() => { if (tab === "later" && orders.moreLater > 0) void refreshBooked(); }, [tab, orders.moreLater]);
  const rows = useLeaving(list, wide ? undefined : open?.key);

  const openView = open && (tab === "new"
    ? <NewOrder key={open.key} entry={open} moved={shown.moved} again={again} place={place} now={now} lateMinutes={orders.lateMinutes} onAnswered={onAnswered} />
    : <MadeOrder key={open.key} entry={open} again={again} tab={tab} place={place} now={now} onAnswered={onAnswered} />);
  const row = (entry: Entry) => (
    <OrderRow entry={entry} tab={tab} locale={locale} now={now} lateUrl={base} lateMinutes={orders.lateMinutes} record={session.records.get(entry.key)}
      selected={wide && entry.key === open?.key} onOpen={() => openOne(entry.key)} onRetry={() => answers.retry(entry.id!)} onClose={() => closeEntry(entry)} />
  );

  const picked = new Set(tab === "ready" ? parts.picked.map((entry) => entry.key) : []);
  const firstPicked = rows.findIndex(({ entry }) => picked.has(entry.key));
  // one list for both parts, so an order that moves between them stays the same element, with what staff had open in it
  const items = (content: (entry: Entry) => ReactNode) => rows.flatMap(({ entry, leaving }, index) => [
    ...(index === firstPicked ? [<li key="picked-up"><h2 className="pt-4 pb-1 text-base font-bold">{pickedUpHeading[locale]}</h2></li>] : []),
    <li key={entry.key} className={cn("nx-row", leaving && "nx-row-out")} inert={leaving}><div className="min-h-0">{content(entry)}</div></li>,
  ]);

  return (
    <div className="grid gap-3">
      {notice}
      <div role="tablist" data-help="tour.counter.tabs" aria-label={ar ? "الطلبات" : "Orders"} onKeyDown={onKeys} className="grid grid-cols-[repeat(4,auto)] gap-1 rounded-xl bg-muted p-1">
        {TABS.map((one) => (
          <button key={one} type="button" role="tab" id={`orders-tab-${one}`} data-tab={one} aria-selected={one === tab} aria-controls="orders-panel" tabIndex={one === tab ? 0 : -1}
            onClick={() => choose(one)} className={cn("min-h-11 rounded-lg px-1 text-[0.8125rem] font-medium whitespace-nowrap min-[400px]:text-base outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              one === tab ? "bg-primary text-primary-foreground" : "text-muted-foreground")}>
            {/* a count is work to do: not the orders the customer already has */}
            {tabName[one][locale]} <span className="tabular-nums">{ready ? (one === "ready" ? tabs.ready.filter((entry) => !entry.marks.gotAt).length : tabs[one].length + (one === "later" ? orders.moreLater : 0)) : ""}</span>
          </button>
        ))}
      </div>
      <div role="tabpanel" id="orders-panel" aria-labelledby={`orders-tab-${tab}`} className="grid gap-2">
        {tab === "new" && scan}
        {!list.length ? <p className="py-8 text-center text-muted-foreground" data-testid="orders-empty"
          data-help={!ready ? undefined : tab === "new" && !noAlerts ? "tour.counter.empty-new" : "tour.counter.empty"}>
          {ready ? (noAlerts && tab === "new" ? emptyNoAlerts[locale] : emptyText[tab][locale]) : ar ? "جارٍ التحميل…" : "Loading…"}</p>
          : wide ? (
            <div data-help="tour.counter.list" className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-start gap-6">
              <ul className="grid divide-y">{items(row)}</ul>
              <div className="sticky top-3">{openView}</div>
            </div>
          ) : (
            <ul data-help="tour.counter.list" className="grid divide-y">{items((entry) => entry.key === open?.key ? openView : row(entry))}</ul>
          )}
      </div>
      {list.length > 0 && <CafeTimes locale={locale} />}
    </div>
  );
}
