// Owns the waiter's scan of a guest's order code: the QR the guest's page shows when its order could not be sent (weak
// internet) or while it waits (public/profile-assets/site/group-cart.js SiteWaiterCode). The code is "NXO1:" and the
// order packed as base64url (deflate-raw when the guest's browser could, 'z', or plain JSON, 'j'). The scan shows the
// order for a last look, then sends it (routes/owner-counter.ts POST .../counter/orders/scan): the server checks every
// field and takes the first copy of the order id, so an order that already arrived answers "Already received" and one the guest cancelled says so.
import { useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { counterCall } from "./counter-api";
import { FreeCodeScanner, canScanFreeCodes } from "./free-code-scan";

export type ScannedOrder = { orderId: string; tableNumber: string; customerName?: string; phone?: string; note?: string;
  items: Array<{ name: string; quantity: number; options?: string[] }> };

const PREFIX = "NXO1:";
const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

/** The order in a code, or null when it is not an order code or does not read as one. Every field is checked again by the server. */
export async function readOrderCode(raw: string): Promise<ScannedOrder | null> {
  if (!raw.startsWith(PREFIX)) return null;
  try {
    const packed = raw.slice(PREFIX.length);
    const bytes = Uint8Array.from(atob(packed.slice(1).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    const plain = packed[0] === "z"
      ? new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer())
      : bytes;
    const code = JSON.parse(new TextDecoder().decode(plain)) as Record<string, unknown>;
    const items = Array.isArray(code.l) ? code.l.slice(0, 40).map((line: unknown) => {
      const [name, quantity, options] = Array.isArray(line) ? line : [];
      return { name: text(name, 80), quantity: Number(quantity), ...(Array.isArray(options) && options.length ? { options: options.slice(0, 8).map((o) => text(o, 60)) } : {}) };
    }) : [];
    const orderId = text(code.i, 36), tableNumber = text(code.t, 12);
    if (!/^[0-9a-fA-F-]{36}$/.test(orderId) || !tableNumber || !items.length || items.some((i) => !i.name || !Number.isInteger(i.quantity))) return null;
    const customerName = text(code.n, 40), phone = text(code.p, 40), note = text(code.o, 100);
    return { orderId, tableNumber, items, ...(customerName ? { customerName } : {}), ...(phone ? { phone } : {}), ...(note ? { note } : {}) };
  } catch {
    return null;
  }
}

export function OrderCodeScan({ ar, base, onSignedOut }: { ar: boolean; base: string; onSignedOut: () => void }) {
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const [scanning, setScanning] = useState(false);
  const [order, setOrder] = useState<ScannedOrder | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  if (!canScanFreeCodes()) return null;

  const send = async () => {
    if (!order) return;
    setBusy(true);
    const answer = await counterCall<{ sent?: true; already?: true; cancelled?: true }>(`${base}/orders/scan`, order);
    setBusy(false);
    if (answer.ok) { setOrder(null); setNote(answer.data.cancelled ? tr("The guest cancelled this order. Nothing was sent.", "ألغى الضيف هذا الطلب. لم يُرسل شيء.")
      : answer.data.already ? tr("Already received. Nothing was sent twice.", "وصل الطلب من قبل. لم يُرسل مرتين.") : tr("Sent to the staff phones.", "أُرسل إلى هواتف الفريق.")); return; }
    if (answer.status === 401 || answer.error === "counter_required") { onSignedOut(); return; }
    setNote(answer.error === "table_out_of_range" ? tr("That table number is not on this page.", "رقم الطاولة غير موجود في هذه الصفحة.")
      : answer.error === "offline" ? tr("No connection. Try again.", "لا يوجد اتصال. حاول مرة أخرى.")
      : answer.error === "invalid_order_code" ? tr("This order code cannot be used.", "لا يمكن استخدام كود الطلب هذا.")
      : tr("The order was not sent. Try again.", "لم يُرسل الطلب. حاول مرة أخرى."));
  };

  if (scanning) {
    return <FreeCodeScanner ar={ar} onCancel={() => setScanning(false)} accept={(raw) => (raw.startsWith(PREFIX) ? raw : null)}
      wrong={tr("That is not an order code.", "هذا ليس كود طلب.")}
      onCode={(raw) => { setScanning(false); void readOrderCode(raw).then((read) => { setOrder(read); setNote(read ? "" : tr("This order code cannot be read.", "تعذرت قراءة كود الطلب.")); }); }} />;
  }
  if (order) {
    return (
      <section className="grid gap-2 rounded-xl border bg-card p-4" aria-label={tr("Scanned order", "الطلب الممسوح")}>
        <p className="text-lg font-semibold">{tr("Table", "طاولة")} {order.tableNumber}{order.customerName ? ` · ${order.customerName}` : ""}</p>
        <ul className="grid gap-1 text-sm">{order.items.map((item, i) => (
          <li key={i}>{item.quantity} × {item.name}{item.options?.length ? ` (${item.options.join(", ")})` : ""}</li>))}</ul>
        {order.note && <p className="text-sm text-muted-foreground">{order.note}</p>}
        <Button type="button" className="h-12 text-base" disabled={busy} onClick={() => void send()}>{tr("Send to the kitchen", "أرسل إلى المطبخ")}</Button>
        <Button type="button" variant="outline" className="h-12 text-base" disabled={busy} onClick={() => setOrder(null)}>{tr("Cancel", "إلغاء")}</Button>
      </section>
    );
  }
  return (
    <div className="grid gap-2">
      <Button type="button" variant="outline" className="h-12 text-base" onClick={() => { setNote(""); setScanning(true); }}>{tr("Scan a guest's order", "امسح طلب ضيف")}</Button>
      {note && <p role="status" className="text-sm text-muted-foreground">{note}</p>}
    </div>
  );
}
