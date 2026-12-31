// The orders this phone confirmed that are still being made, each with Ready (owner, Dec 22), then those ready and not collected yet, and
// for a few minutes those the guest has ("I got it"), from this phone's kept orders (store.ts). What happened elsewhere arrives with the
// late-minutes read (counter-ring/late.ts), asked here as the screen opens; "I got it" also over the live connection (../unrung/). It shows nothing while there are none, can be folded for good
// by a café that never taps Ready, and drops an order after two hours as the guest's page does. The steps themselves are
// ../screens/order-made.tsx. Loaded on its own, after the page.
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/apps/shared/components/ui/button";
import { pagerOrderHash } from "../screens/pager-order";
import { orderHeading } from "../screens/order-lines";
import { minutesLeft, ReadyStep, type MadeCalls } from "../screens/order-made";
import { askWhenWaiting } from "../counter-ring/late";
import { awaitsGuest, KEPT_CHANGED, LIST_MS, listKeptSince, markKeptClosed, type KeptOrder } from "./store";

/** A received order stays this long after the guest said so, then leaves by itself. */
const RECEIVED_MS = 5 * 60_000;
const FOLDED = "nextap.owner.madeOrdersFolded";

/** Confirmed here in the last two hours, not marked ready and not received, oldest first. */
export const beingMade = (orders: KeptOrder[], now: number) => orders.filter((order) => !order.readyAt && awaitsGuest(order, now)).reverse();

/** After the counter: ready and not collected yet, and just received; oldest first. */
export const afterMade = (orders: KeptOrder[], now: number) => orders.filter((order) => !order.closedAt
  && (order.gotAt ? now - order.gotAt < RECEIVED_MS && order.state !== "cancelled" : Boolean(order.readyAt) && awaitsGuest(order, now))).reverse();

/** The list's heading: what is being made while anything is, else what the rows under it are. */
export function listTitle(making: KeptOrder[], after: KeptOrder[], ar: boolean): string {
  if (making.length) return ar ? `قيد التحضير (${making.length})` : `Being made (${making.length})`;
  const waiting = after.filter((order) => !order.gotAt).length;
  if (waiting) return ar ? `جاهز، لم يُستلم (${waiting})` : `Ready, not collected (${waiting})`;
  return ar ? `استلمها العميل (${after.length})` : `Picked up by customer (${after.length})`;
}

export default function MadeOrders({ ar, pageId, base, calls, guestPage }: { ar: boolean; pageId: string; /** The screen's address for this branch, for the late-minutes read. */ base: string; calls: MadeCalls;
  /** The branch's public address, for the WhatsApp words. */ guestPage?: string | null | undefined }) {
  const navigate = useNavigate();
  useEffect(() => { void askWhenWaiting(base); }, [base]);
  const [orders, setOrders] = useState<KeptOrder[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [open, setOpen] = useState(() => localStorage.getItem(FOLDED) !== "1");
  useEffect(() => {
    let current = true;
    const read = () => void listKeptSince(pageId, Date.now() - 2 * LIST_MS).then((rows) => { if (current) { setOrders(rows); setNow(Date.now()); } }, () => undefined);
    read();
    window.addEventListener(KEPT_CHANGED, read);
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => { current = false; window.removeEventListener(KEPT_CHANGED, read); clearInterval(timer); };
  }, [pageId]);
  const making = beingMade(orders, now), after = afterMade(orders, now), shown = [...making, ...after];
  if (!shown.length) return null;
  return (
    <details className="mb-5 rounded-lg border bg-card p-4" open={open} onToggle={(event) => {
      const next = event.currentTarget.open;
      setOpen(next);
      if (next) localStorage.removeItem(FOLDED); else localStorage.setItem(FOLDED, "1");
    }}>
      <summary className="cursor-pointer text-base font-semibold">{listTitle(making, after, ar)}</summary>
      <ul className="mt-3 grid gap-3">
        {shown.map((order) => {
          const left = minutesLeft(order, now), done = Boolean(order.readyAt || order.gotAt);
          return (
            <li key={order.key} className="grid gap-2 border-t pt-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-medium">{orderHeading(order, ar ? "ar" : "en")}</span>
                {left !== null && !done && <span className="text-muted-foreground tabular-nums">{left > 0 ? (ar ? `باقي ${left} د` : `${left} min left`) : ar ? "حان الوقت" : "Due now"}</span>}
                <Button type="button" size="sm" variant="ghost" className="ms-auto" onClick={() => {
                  if (done) void markKeptClosed(order.id!); else navigate({ hash: pagerOrderHash(order) });
                }}>{done ? (ar ? "إغلاق" : "Close") : ar ? "فتح" : "Open"}</Button>
              </div>
              <ReadyStep ar={ar} order={order} ready={calls.ready} readyAt={order.readyAt} gotAt={order.gotAt} guestPage={guestPage} />
            </li>
          );
        })}
      </ul>
    </details>
  );
}
