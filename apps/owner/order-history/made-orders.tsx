// The orders this phone confirmed that are still being made, each with Ready (owner, Dec 22), from this phone's kept orders (store.ts). It
// shows nothing while there are none, can be folded for good by a café that never taps Ready, and drops an order after two hours
// as the guest's page does. The steps themselves are ../screens/order-made.tsx. Loaded on its own, after the page.
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/apps/shared/components/ui/button";
import { pagerOrderHash } from "../screens/pager-order";
import { orderHeading } from "../screens/order-lines";
import { minutesLeft, ReadyStep, type MadeCalls } from "../screens/order-made";
import { KEPT_CHANGED, listKeptSince, type KeptOrder } from "./store";

const SHOWN_MS = 2 * 3_600_000;
const FOLDED = "nextap.owner.madeOrdersFolded";

/** Confirmed here in the last two hours and not marked ready, oldest first. */
export const beingMade = (orders: KeptOrder[], now: number) => orders
  .filter((order) => order.id && (order.state === "done" || order.state === "stamped") && !order.readyAt && now - (order.doneAt ?? order.receivedAt) < SHOWN_MS).reverse();

export default function MadeOrders({ ar, pageId, calls }: { ar: boolean; pageId: string; calls: MadeCalls }) {
  const navigate = useNavigate();
  const [orders, setOrders] = useState<KeptOrder[]>([]);
  const [now, setNow] = useState(() => Date.now());
  // An order marked ready here stays until staff close it, so they read whether the guest was reached.
  const [told, setTold] = useState<string[]>([]);
  const [open, setOpen] = useState(() => localStorage.getItem(FOLDED) !== "1");
  useEffect(() => {
    let current = true;
    const read = () => void listKeptSince(pageId, Date.now() - 24 * 3_600_000).then((rows) => { if (current) { setOrders(rows); setNow(Date.now()); } }, () => undefined);
    read();
    window.addEventListener(KEPT_CHANGED, read);
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => { current = false; window.removeEventListener(KEPT_CHANGED, read); clearInterval(timer); };
  }, [pageId]);
  const making = beingMade(orders, now), shown = [...making, ...orders.filter((order) => order.id && told.includes(order.id) && !making.includes(order))];
  if (!shown.length) return null;
  return (
    <details className="mb-5 rounded-lg border bg-card p-4" open={open} onToggle={(event) => {
      const next = event.currentTarget.open;
      setOpen(next);
      if (next) localStorage.removeItem(FOLDED); else localStorage.setItem(FOLDED, "1");
    }}>
      <summary className="cursor-pointer text-base font-semibold">{ar ? `قيد التحضير (${making.length})` : `Being made (${making.length})`}</summary>
      <ul className="mt-3 grid gap-3">
        {shown.map((order) => {
          const left = minutesLeft(order, now);
          return (
            <li key={order.key} className="grid gap-2 border-t pt-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-medium">{orderHeading(order, ar ? "ar" : "en")}</span>
                {left !== null && !order.readyAt && <span className="text-muted-foreground tabular-nums">{left > 0 ? (ar ? `باقي ${left} د` : `${left} min left`) : ar ? "حان الوقت" : "Due now"}</span>}
                <Button type="button" size="sm" variant="ghost" className="ms-auto" onClick={() => {
                  if (order.readyAt) setTold(told.filter((id) => id !== order.id)); else navigate({ hash: pagerOrderHash(order) });
                }}>{order.readyAt ? (ar ? "إغلاق" : "Close") : ar ? "فتح" : "Open"}</Button>
              </div>
              <ReadyStep ar={ar} order={order} ready={async (orderId) => {
                const answer = await calls.ready(orderId);
                if (!("error" in answer)) setTold((ids) => [...ids, orderId]);
                return answer;
              }} readyAt={order.readyAt} />
            </li>
          );
        })}
      </ul>
    </details>
  );
}
