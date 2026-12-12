// Owner card for one pager order opened from its notification. Owns reading the order from the address's `#order=`
// part (put there by public/pager-sw.js; never sent to a server) and its copy. The workspace shows it only after the
// owner's sign-in and access to the page are confirmed. NexTap stores no order content; Done and Ignore mark the
// order's limit row (domain/pager-order-guard.ts) through the route the caller passes.
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/apps/shared/components/ui/button";

export type PagerOrder = { table: string; name: string; items: Array<{ n: string; q: number; o?: string[] }>; note: string; truncated: number; receivedAt: number;
  /** Server id for Done / Ignore (orders sent before the order limits have none). */ id?: string;
  /** The guest's phone had an order ignored, or kept hitting the order limits, in the last day. */ flagged?: boolean };
/** Marks the order on the server; true when it worked. The owner app and the cashier screen each pass their own route. */
export type MarkPagerOrder = (orderId: string, action: "done" | "ignore") => Promise<boolean>;

const text = (value: unknown, max: number) => typeof value === "string" ? value.slice(0, max) : "";

/** Reads `#order=<base64url JSON>`; anything that does not look like an order is ignored. */
export function readPagerOrder(hash: string): PagerOrder | null {
  const match = /^#order=([A-Za-z0-9_-]{1,12000})$/.exec(hash);
  if (!match) return null;
  try {
    const base64 = match[1]!.replace(/-/g, "+").replace(/_/g, "/");
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const raw = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
    const items = Array.isArray(raw.items) ? raw.items.slice(0, 40).flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const entry = item as Record<string, unknown>;
      const options = Array.isArray(entry.o) ? entry.o.slice(0, 8).map((option) => text(option, 60)).filter(Boolean) : [];
      const quantity = Number(entry.q);
      return [{ n: text(entry.n, 120), q: Number.isInteger(quantity) && quantity > 0 && quantity < 100 ? quantity : 1, ...(options.length ? { o: options } : {}) }];
    }) : [];
    const receivedAt = Number(raw.receivedAt);
    const id = typeof raw.id === "string" && /^[0-9a-f-]{36}$/.test(raw.id) ? raw.id : null;
    return { table: text(raw.table, 12), name: text(raw.name, 40), items, note: text(raw.note, 100), truncated: Math.max(0, Math.min(40, Number(raw.truncated) || 0)), receivedAt: Number.isFinite(receivedAt) ? receivedAt : Date.now(),
      ...(id ? { id } : {}), ...(raw.flagged === true ? { flagged: true } : {}) };
  } catch {
    return null;
  }
}

/** Moves an already open owner app to the order a notification tap sent, so the owner is not asked to sign in again. */
export function usePagerOpenMessages() {
  const navigate = useNavigate();
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: unknown; url?: unknown } | null;
      if (data?.type !== "nextap-pager-open" || typeof data.url !== "string") return;
      const url = new URL(data.url, window.location.origin);
      if (url.origin !== window.location.origin || !url.pathname.startsWith("/owner/")) return;
      navigate(`${url.pathname}${url.hash}`);
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [navigate]);
}

export function PagerOrderCard({ locale, onMark }: { locale: "en" | "ar"; onMark?: MarkPagerOrder }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [order, setOrder] = useState<PagerOrder | null>(() => readPagerOrder(location.hash));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => { setOrder(readPagerOrder(location.hash)); setFailed(false); }, [location.hash]);
  if (!order) return null;
  const ar = locale === "ar";
  const close = () => { setOrder(null); navigate(`${location.pathname}${location.search}`, { replace: true }); };
  // Done frees the table's place under the 3-waiting limit; Ignore marks it fake and flags that phone's next orders.
  const mark = async (action: "done" | "ignore") => {
    if (!order.id || !onMark || busy) return;
    setBusy(true); setFailed(false);
    const ok = await onMark(order.id, action).catch(() => false);
    setBusy(false);
    if (ok) close(); else setFailed(true);
  };
  const time = new Date(order.receivedAt).toLocaleTimeString(ar ? "ar-EG" : "en-GB", { hour: "2-digit", minute: "2-digit" });
  return (
    <section aria-labelledby="pager-order-title" className="mb-5 grid gap-3 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="grid gap-0.5">
          <h2 id="pager-order-title" className="text-base font-semibold">
            {ar ? `طاولة ${order.table}` : `Table ${order.table}`}{order.name ? ` · ${order.name}` : ""}
          </h2>
          <p className="text-xs text-muted-foreground">{ar ? `وصل الساعة ${time}` : `Received at ${time}`}</p>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={close}>{ar ? "إغلاق" : "Close"}</Button>
      </div>
      {order.items.length ? (
        <ul className="grid gap-1.5 text-sm">
          {order.items.map((item, index) => (
            <li key={index}><span className="font-medium">{item.q} × {item.n}</span>{item.o?.length ? <span className="text-muted-foreground"> ({item.o.join(ar ? "، " : ", ")})</span> : null}</li>
          ))}
        </ul>
      ) : <p className="text-sm text-muted-foreground">{ar ? "لا توجد أصناف في هذا الطلب." : "This order has no items."}</p>}
      {order.truncated > 0 && <p className="text-xs text-muted-foreground">{ar ? `و${order.truncated} أصناف أخرى لم تسعها الرسالة.` : `${order.truncated} more items did not fit in the notification.`}</p>}
      {order.note && <p className="text-sm"><span className="font-medium">{ar ? "ملاحظة: " : "Note: "}</span>{order.note}</p>}
      {order.flagged && <p role="note" className="rounded-md bg-amber-100 p-2 text-sm text-amber-950">{ar ? "تحقق قبل التحضير: هذا الهاتف تجاهل الموظفون طلبًا منه أو تجاوز حد الطلبات اليوم." : "Check before you make it: staff ignored an order from this phone, or it kept hitting the order limit, today."}</p>}
      {order.id && onMark && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" disabled={busy} onClick={() => void mark("done")}>{ar ? "تم" : "Done"}</Button>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void mark("ignore")}>{ar ? "تجاهل (طلب وهمي)" : "Ignore (fake order)"}</Button>
        </div>
      )}
      {failed && <p role="alert" className="text-sm text-destructive">{ar ? "لم يُحفظ. حاول مرة أخرى." : "Not saved. Try again."}</p>}
    </section>
  );
}
