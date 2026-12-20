// Today's confirmed orders on a cashier phone (which has no Order history screen): a folded list read from this phone's
// kept orders (store.ts), each with Open, which shows the order's card again, where a confirmed order of today can be
// cancelled (owner, Dec 20: a delivery the guest never took). A confirmed order not yet ready has Ready, with the guest's
// countdown when it has one (the guest's pager, owner Dec 20; `onReady` is the cashier route).
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Badge } from "@/apps/shared/components/ui/badge";
import { Button } from "@/apps/shared/components/ui/button";
import { pagerOrderHash } from "../screens/pager-order";
import { orderHeading } from "../screens/order-lines";
import { listKeptOrders, type KeptOrder } from "./store";
import { noteReadyMark, readyMark } from "./ready-marks";
import { ReadyCountdown } from "../screens/order-ready";

const startOfToday = () => { const start = new Date(); start.setHours(0, 0, 0, 0); return start.getTime(); };

export function TodayOrders({ ar, pageId, onReady }: { ar: boolean; pageId: string; onReady?: (orderId: string) => Promise<boolean> }) {
  const navigate = useNavigate();
  const [readyIds, setReadyIds] = useState<Record<string, boolean>>({});
  const [busyId, setBusyId] = useState("");
  const markReady = async (order: KeptOrder) => {
    if (!order.id || !onReady || busyId) return;
    setBusyId(order.id);
    const ok = await onReady(order.id).catch(() => false);
    setBusyId("");
    if (ok) { noteReadyMark(order.id, { readyAt: Date.now() }); setReadyIds((ids) => ({ ...ids, [order.id!]: true })); }
  };
  const [orders, setOrders] = useState<KeptOrder[] | null>(null);
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const show = () => {
    setOpen(true); setFailed(false);
    const from = startOfToday();
    listKeptOrders(pageId).then((rows) => setOrders(rows.filter((order) => order.receivedAt >= from && order.id
      && (order.state === "done" || order.state === "stamped" || order.state === "cancelled"))), () => setFailed(true));
  };
  const state = (order: KeptOrder) => order.state === "cancelled" ? (ar ? "ملغي" : "Cancelled") : order.state === "stamped" ? (ar ? "مختوم" : "Stamped") : (ar ? "تم" : "Done");
  if (!open) return <Button type="button" variant="outline" className="justify-self-start" onClick={show}>{ar ? "طلبات اليوم المؤكدة" : "Today's confirmed orders"}</Button>;
  return (
    <section className="grid gap-2 rounded-lg border p-3" aria-label={ar ? "طلبات اليوم المؤكدة" : "Today's confirmed orders"}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">{ar ? "طلبات اليوم المؤكدة" : "Today's confirmed orders"}</h2>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>{ar ? "إخفاء" : "Hide"}</Button>
      </div>
      <p className="text-xs text-muted-foreground">{ar ? "من هذا الهاتف فقط. افتح الطلب لإلغائه إذا لم يُستلم." : "From this phone only. Open an order to cancel it if it wasn't received."}</p>
      {failed ? <p role="alert" className="text-sm text-destructive">{ar ? "هذا المتصفح لا يستطيع قراءة الطلبات المحفوظة." : "This browser can't read the kept orders."}</p>
        : !orders ? null : !orders.length ? <p className="text-sm text-muted-foreground">{ar ? "لا توجد طلبات مؤكدة اليوم على هذا الهاتف." : "No confirmed orders today on this phone."}</p> : (
          <ul className="grid">
            {orders.map((order) => (
              <li key={order.key} className="flex flex-wrap items-center gap-2 border-b py-2 text-sm last:border-b-0">
                <span className="font-medium">{orderHeading(order, ar ? "ar" : "en")}</span>
                <span className="text-xs text-muted-foreground" dir="ltr">{new Date(order.receivedAt).toLocaleTimeString(ar ? "ar-EG" : "en-GB", { hour: "2-digit", minute: "2-digit" })}</span>
                <Badge variant="secondary">{state(order)}</Badge>
                {order.id && order.state !== "cancelled" && (readyIds[order.id] || readyMark(order.id).readyAt)
                  ? <Badge className="bg-emerald-700 text-white">{ar ? "جاهز" : "Ready"}</Badge>
                  : order.id && order.state !== "cancelled" ? <ReadyCountdown ar={ar} order={order} mark={readyMark(order.id)} /> : null}
                {onReady && order.id && order.state !== "cancelled" && !readyIds[order.id] && !readyMark(order.id).readyAt && (
                  <Button type="button" size="sm" className="ms-auto bg-emerald-700 text-white hover:bg-emerald-800" disabled={busyId === order.id}
                    onClick={() => void markReady(order)}>{ar ? "جاهز" : "Ready"}</Button>)}
                <Button type="button" size="sm" variant="outline" className={onReady ? "" : "ms-auto"} onClick={() => navigate({ hash: pagerOrderHash(order) })}>{ar ? "فتح" : "Open"}</Button>
              </li>
            ))}
          </ul>
        )}
    </section>
  );
}
