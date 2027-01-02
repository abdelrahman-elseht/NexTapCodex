// Owns the waiter's scan of a customer's order code: the QR the guest's page shows when its order could not be sent (weak
// internet) or while it waits (public/profile-assets/site/group-cart.js SiteWaiterCode). The code is "NXO2:" and the
// order's JSON deflated (deflate-raw) in base45 (RFC 9285, the QR's alphanumeric letters, so the code is smaller), or
// "NXO1:" from a browser without deflate (or an older page): base64url, deflated ('z') or plain JSON ('j'). The scan shows the
// order for a last look, then sends it (routes/owner-counter.ts POST .../counter/orders/scan): the server checks every
// field and takes the first copy of the order id, so an order that already arrived answers "Already received" and one the guest cancelled says so.
// The code carries names only; the server prices it from the published menu (Job 8 item 3): the card asks for that priced
// view first (`preview: true`) and shows each line's price, the flags (sold out, not on the menu) and the total before Send.
// A flagged order goes only when the cashier taps "Send anyway" (`confirmFlagged: true`). A code over 40 lines is refused
// with its count, never cut (Job 8 item 4); names are read up to 80 letters, options 60 (item 5).
import { useState } from "react";
import { ScanLine } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { counterCall } from "./counter-api";
import { FreeCodeScanner, canScanFreeCodes } from "./free-code-scan";
import { orderCodeProblem } from "@/workers/phase1-foundation/src/domain/order-code-age";
import { cleanPagerOrder, type PagerOrder } from "../pager-order";
import { OrderWarnings } from "../order-card-parts";
import { OrderLines } from "../order-lines";

export type ScannedOrder = { orderId: string; tableNumber: string; customerName?: string; phone?: string; note?: string; /** The one-time code of the loyalty gift the guest uses. */ gift?: string; /** In a shared cart: the units of each line that are the sender's own. */ own?: number[]; /** Friends' gifts in it, each on its own person's units. */ friendGifts?: Array<{ code: string; own: number[] }>;
  items: Array<{ name: string; quantity: number; options?: string[] }>; orderedAt?: number };

const B45 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";
const inflate = async (bytes: Uint8Array) => new Uint8Array(await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
/** RFC 9285 base45: three letters for two bytes, two for a last one; null on a letter or value outside it. */
export function fromBase45(text: string): Uint8Array | null {
  const out: number[] = [];
  for (let i = 0; i < text.length; i += 3) {
    const part = [...text.slice(i, i + 3)].map((c) => B45.indexOf(c));
    if (part.length < 2 || part.includes(-1)) return null;
    const n = part[0]! + part[1]! * 45 + (part[2] ?? 0) * 2025;
    if (part.length === 3 ? n > 0xffff : n > 0xff) return null;
    if (part.length === 3) out.push(n >> 8, n & 255); else out.push(n);
  }
  return Uint8Array.from(out);
}
// cut by letters, as the guest page cuts (site/pager-request.js), so a cut never splits an emoji or other two-part letter
const text = (value: unknown, max: number) => (typeof value === "string" ? Array.from(value.trim()).slice(0, max).join("") : "");
/** The most lines one order (and so one code) may have: the order routes' limit. */
export const MAX_CODE_LINES = 40;
type PricedLine = { name: string; quantity: number; options?: string[]; lineMinor?: number; problem?: "gone" | "sold_out" | "off_time" | "option" | "not_on_menu"; offer?: true };
/** The server's priced view of a scanned order (routes/owner-counter.ts): lines, totals and offers in minor units. */
export type ScanPrices = { lines?: PricedLine[]; totals?: { subtotalMinor: number; serviceMinor: number; taxMinor: number; deliveryFeeMinor: number; totalMinor: number; currency: string };
  offers?: Array<{ label: string; minor: number }>;
  /** The sender's loyalty gift could not be used on it. */ giftMissed?: string; /** Nor these friends'. */ friendGifts?: Array<{ at: number; why: string }> };
/** The scanned order as the staff card draws it, with the server's prices and flags; null when the server sent none
 * (a page with no published menu). */
export function pricedScan(order: ScannedOrder, prices: ScanPrices): PagerOrder | null {
  if (!prices.lines?.length || !prices.totals) return null;
  const t = prices.totals;
  return cleanPagerOrder({ table: order.tableNumber, name: order.customerName ?? "", note: order.note ?? "",
    items: prices.lines.map((line) => ({ n: line.name, q: line.quantity, ...(line.options ? { o: line.options } : {}), ...(line.lineMinor !== undefined ? { p: line.lineMinor } : {}),
      ...(line.problem ? { x: line.problem } : {}), ...(line.offer ? { d: 1 } : {}) })),
    prices: { subtotal: t.subtotalMinor, service: t.serviceMinor, tax: t.taxMinor, delivery: t.deliveryFeeMinor, total: t.totalMinor, currency: t.currency },
    ...(prices.offers?.length ? { offers: prices.offers.map((offer) => offer.label), offerMinors: prices.offers.map((offer) => offer.minor) } : {}), ...(prices.giftMissed || prices.friendGifts?.length ? { gift: "missed" } : {}) });
}

/** The order in a code, why its time can't be taken (domain/order-code-age.ts: "no_time", "old" or "ahead"), or null when
 * it is not an order code or does not read as one. Every field, the time included, is checked again by the server. */
export async function readOrderCode(raw: string, now = Date.now()): Promise<ScannedOrder | "no_time" | "old" | "ahead" | { tooMany: number } | null> {
  if (!raw.startsWith("NXO1:") && !raw.startsWith("NXO2:")) return null;
  try {
    const packed = raw.slice(5);
    let plain: Uint8Array;
    if (raw.startsWith("NXO2:")) {
      const bytes = fromBase45(packed);
      if (!bytes) return null;
      plain = await inflate(bytes);
    } else {
      const bytes = Uint8Array.from(atob(packed.slice(1).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
      plain = packed[0] === "z" ? await inflate(bytes) : bytes;
    }
    const code = JSON.parse(new TextDecoder().decode(plain)) as Record<string, unknown>;
    if (Array.isArray(code.l) && code.l.length > MAX_CODE_LINES) return { tooMany: code.l.length };
    const items = Array.isArray(code.l) ? code.l.map((line: unknown) => {
      const [name, quantity, options] = Array.isArray(line) ? line : [];
      return { name: text(name, 80), quantity: Number(quantity), ...(Array.isArray(options) && options.length ? { options: options.slice(0, 8).map((o) => text(o, 60)) } : {}) };
    }) : [];
    const orderId = text(code.i, 36), tableNumber = text(code.t, 12);
    if (!/^[0-9a-fA-F-]{36}$/.test(orderId) || !tableNumber || !items.length || items.some((i) => !i.name || !Number.isInteger(i.quantity))) return null;
    const orderedAt = Number(code.a) * 60_000;
    const problem = orderCodeProblem(orderedAt, now);
    if (problem) return problem;
    const customerName = text(code.n, 40), phone = text(code.p, 40), note = text(code.o, 100), gift = text(code.g, 44);
    const friendGifts = Array.isArray(code.f) ? code.f.map((one: unknown) => { const [friend, units] = Array.isArray(one) ? one : []; return { code: text(friend, 44), own: Array.isArray(units) ? units.map(Number) : [] }; }) : [];
    return { orderId, tableNumber, items, orderedAt, ...(customerName ? { customerName } : {}), ...(phone ? { phone } : {}), ...(note ? { note } : {}), ...(gift.length === 44 ? { gift } : {}), ...(Array.isArray(code.m) ? { own: code.m.map(Number) } : {}), ...(friendGifts.length ? { friendGifts } : {}) };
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
  // the server's prices for the order on the card; null until they come, or when the page has none
  const [view, setView] = useState<PagerOrder | null>(null);
  if (!canScanFreeCodes()) return null;
  const flagged = Boolean(view?.items.some((item) => item.x));

  const timeWords = (problem: "no_time" | "old" | "ahead") => problem === "ahead"
    ? tr("This order code's time is ahead of this phone's clock. Check the date and time on the customer's phone and on this one.",
      "وقت كود الطلب هذا متقدم عن ساعة هذا الهاتف. راجع التاريخ والوقت على هاتف العميل وعلى هذا الهاتف.")
    : problem === "no_time" ? tr("This order code has no time in it. Ask the customer to reload the page and order again.",
      "كود الطلب هذا لا يحمل وقتًا. اطلب من العميل أن يعيد تحميل الصفحة ويطلب مرة أخرى.")
    : tr("This order code is more than 3 hours old. Ask the customer to order again.", "كود الطلب هذا قديم (أكثر من 3 ساعات). اطلب من العميل أن يطلب مرة أخرى.");
  const tooMany = (count: number) => tr(`This code has ${count} items; only ${MAX_CODE_LINES} can be sent. Ask the customer to send a second order.`,
    `في هذا الكود ${count} صنفًا، ويمكن إرسال ${MAX_CODE_LINES} فقط. اطلب من العميل أن يرسل طلبًا ثانيًا.`);
  // the server's priced view before Send: one request that writes and rings nothing
  const preview = async (scanned: ScannedOrder) => {
    setBusy(true);
    const answer = await counterCall<ScanPrices>(`${base}/orders/scan`, { ...scanned, preview: true });
    setBusy(false);
    if (answer.ok) { setView(pricedScan(scanned, answer.data)); return; }
    if (answer.status === 401 || answer.error === "counter_required") { onSignedOut(); return; }
    // no prices (offline, an old Worker): the card shows names; Send still has the server check them
    setView(null);
  };
  const send = async () => {
    if (!order) return;
    setBusy(true);
    setNote("");
    const answer = await counterCall<{ sent?: true; already?: true; cancelled?: true }>(`${base}/orders/scan`,
      { ...order, ...(flagged ? { confirmFlagged: true } : {}), ...(view?.prices ? { expectTotalMinor: view.prices.total } : {}) });
    setBusy(false);
    if (answer.ok) { setOrder(null); setView(null); setNote(answer.data.cancelled ? tr("The customer cancelled this order. Nothing was sent.", "ألغى العميل هذا الطلب. لم يُرسل شيء.")
      : answer.data.already ? tr("Already received. Nothing was sent twice.", "وصل الطلب من قبل. لم يُرسل مرتين.") : tr("Sent to the staff phones.", "أُرسل إلى هواتف الفريق.")); return; }
    if (answer.status === 401 || answer.error === "counter_required") { onSignedOut(); return; }
    // the menu changed since the card was drawn: the server's new prices and flags replace it, and the cashier looks again
    if (answer.error === "order_flagged" || answer.error === "prices_changed") {
      setView(pricedScan(order, answer.body as ScanPrices));
      setNote(tr("The menu changed since the scan. Check the order, then send.", "تغيرت القائمة منذ المسح. راجع الطلب ثم أرسله."));
      return;
    }
    setNote(answer.error === "staff_unavailable" ? tr("No staff phone is receiving orders right now. Connect a phone in Pager devices.", "لا يوجد هاتف للفريق يستقبل الطلبات الآن. اربط هاتفًا من أجهزة التنبيه.")
      : answer.error === "too_many_items" ? tooMany(Number(answer.body.count) || MAX_CODE_LINES + 1)
      : answer.error === "table_out_of_range" ? tr("That table number is not on this page.", "رقم الطاولة غير موجود في هذه الصفحة.")
      : answer.error === "offline" ? tr("No connection. Try again.", "لا يوجد اتصال. حاول مرة أخرى.")
      : answer.error === "order_code_too_old" ? timeWords("old") : answer.error === "order_code_ahead" ? timeWords("ahead")
      : answer.error === "invalid_order_code" ? tr("This order code cannot be used.", "لا يمكن استخدام كود الطلب هذا.")
      : tr("The order was not sent. Try again.", "لم يُرسل الطلب. حاول مرة أخرى."));
  };

  if (scanning) {
    return <FreeCodeScanner ar={ar} onCancel={() => setScanning(false)} accept={(raw) => (/^NXO[12]:/.test(raw) ? raw : null)}
      wrong={tr("That is not an order code.", "هذا ليس كود طلب.")}
      byHand={tr("take the order from the customer's screen", "خذ الطلب من شاشة العميل")}
      onCode={(raw) => { setScanning(false); void readOrderCode(raw).then((read) => {
        if (typeof read === "string") { setOrder(null); setNote(timeWords(read)); return; }
        if (read && "tooMany" in read) { setOrder(null); setNote(tooMany(read.tooMany)); return; }
        setOrder(read);
        setView(null);
        setNote(read ? "" : tr("This order code cannot be read.", "تعذرت قراءة كود الطلب."));
        if (read) void preview(read); }); }} />;
  }
  if (order) {
    return (
      <section className="grid gap-2 border-b pb-4" aria-label={tr("Scanned order", "الطلب الممسوح")}>
        <p className="text-lg font-semibold">{tr("Table", "طاولة")} {order.tableNumber}{order.customerName ? ` · ${order.customerName}` : ""}</p>
        {/* the server's prices, flags and total (the staff order card's lines); names only until they come */}
        {view && <OrderWarnings order={view} ar={ar} />}
        {view ? <OrderLines order={view} locale={ar ? "ar" : "en"} /> : <>
          <ul className="grid gap-1 text-sm">{order.items.map((item, i) => (
            <li key={i} dir="auto" className="break-words">{item.quantity} × {item.name}{item.options?.length ? ` (${item.options.join(", ")})` : ""}</li>))}</ul>
          {order.note && <p className="text-sm text-muted-foreground">{order.note}</p>}
          <p className="text-sm text-muted-foreground">{busy ? tr("Checking the prices on the menu…", "جارٍ التحقق من الأسعار في القائمة…")
            : tr("Prices could not be checked. Staff will see names only.", "تعذر التحقق من الأسعار. سيرى الفريق الأسماء فقط.")}</p></>}
        {flagged && <p className="text-sm font-semibold text-amber-700">{tr("Some items are sold out or not on the menu, so they are not in the total. Check with the customer before you send.",
          "بعض الأصناف نفدت أو ليست في القائمة، فهي خارج الإجمالي. راجع العميل قبل الإرسال.")}</p>}
        {/* why the last send failed (job 7: a 503 showed nothing, the note sat on the screen behind this one) */}
        {note && <p role="alert" className="text-sm font-medium text-destructive">{note}</p>}
        <Button type="button" size="touch-lg" className="text-base" disabled={busy} onClick={() => void send()}>{flagged ? tr("Send anyway", "أرسل رغم ذلك") : tr("Send to the kitchen", "أرسل إلى المطبخ")}</Button>
        <Button type="button" variant="outline" size="touch-lg" className="text-base" disabled={busy} onClick={() => { setOrder(null); setView(null); setNote(""); }}>{tr("Cancel", "إلغاء")}</Button>
      </section>
    );
  }
  return (
    <div className="grid justify-items-end">
      <Button type="button" variant="link" size="touch" className="gap-1.5 px-0 text-base" data-testid="scan-order" data-help="tour.counter.scan" onClick={() => { setNote(""); setScanning(true); }}>
        <ScanLine aria-hidden="true" className="size-4" />{tr("Scan order", "مسح طلب")}</Button>
      {note && <p role="status" className="justify-self-start text-sm text-muted-foreground">{note}</p>}
    </div>
  );
}
