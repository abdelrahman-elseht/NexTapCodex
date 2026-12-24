// Owner card for one pager order opened from its notification. Owns reading the order from the address's `#order=`
// part (put there by public/pager-sw.js; never sent to a server) and its copy. The workspace shows it only after the
// owner's sign-in and access to the page are confirmed. NexTap stores no order content; Done and Ignore mark the
// order's limit row (domain/pager-order-guard.ts) through the route the caller passes. A delivery or pickup order shows the
// guest's WhatsApp number from the notification. With loyalty on, Confirm also gives the guest's stamp in the same request
// when its conditions are met (owner, Dec 22; the Worker's domain/loyalty-confirm.ts): the order always confirms, and the card
// then says "Stamped: 4 of 5" with Undo, or in a few words why there was no stamp (order-stamp.ts). A table order with no
// number lets staff type the guest's WhatsApp number, before Confirm or after. Group guests are stamped only when staff count
// them, before Confirm or after. After a stamp, the WhatsApp button (counter/share-card.tsx) opens a chat to the guest's
// number with the thank-you message typed in. A confirmed order also has Ready and Cancel (order-made.tsx). As it opens, the card asks
// the Worker what has become of the order (another phone answered it, someone cancelled it) and then offers only the steps left;
// while it asks, or offline, it keeps what the notification and this phone know. What it knows and does is order-card-state.ts,
// shared with the cashier's open order; the parts both draw are order-card-parts.tsx.
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button, buttonVariants } from "@/apps/shared/components/ui/button";
import { clipWords } from "../clip-words";
import { callLink, whatsappLink } from "./guest-card-share";
import type { ConfirmOutcome, StampOutcome } from "./order-stamp";
import { CancelStep, ReadyStep, type MadeCalls } from "./order-made";
import { useOrderCard } from "./order-card-state";
import { GroupStamps, LoyaltyNumberForm, OrderWarnings, StampResult, StampRetry } from "./order-card-parts";
import { answeredState, markAnswered, markKeptOrder } from "./order-record";
import { OrderLines, orderHeading } from "./order-lines";
import { isLate } from "../counter-ring/late";
import { LateBadge } from "../counter-ring/late-badge";

/** A priced order's line (routes/pager.ts): `p` its price for the quantity in minor units, or `x` why the page no longer offers it. */
export type PagerOrderItem = { n: string; q: number; o?: string[]; p?: number; x?: "gone" | "sold_out" | "option" | "not_on_menu" };
/** A priced order's totals in minor units, from the published menu (`pr` in the push): staff charge `total`. */
export type PagerOrderPrices = { subtotal: number; service: number; tax: number; delivery: number; total: number; currency: string };
export type PagerOrder = { table: string; name: string; items: PagerOrderItem[]; note: string; truncated: number; receivedAt: number;
  /** Server id for Done / Ignore (orders sent before the order limits have none). */ id?: string;
  /** The guest's phone had an order ignored, or kept hitting the order limits, in the last day. */ flagged?: boolean;
  /** The server saw the same items from this table or phone number in the last 10 minutes. */ repeat?: boolean;
  /** A delivery or pickup order (a table order has none), with the guest's WhatsApp number and the address or pickup time. */
  mode?: "delivery" | "pickup"; phone?: string; details?: string;
  /** The checkout offers on the order, one line each (`of` in the push); on a priced order the server's own, with amounts. */ offers?: string[];
  /** A priced order's offer amounts, in the order of `offers` (`om`). */ offerMinors?: number[];
  /** A priced order's totals; an order from an older guest page has none. */ prices?: PagerOrderPrices;
  /** The delivery form's building / floor / apartment line, kept apart from the street and area in `details`. */ building?: string;
  /** The guest's delivery instructions (gate code, landmark), kept apart from the address. */ instructions?: string;
  /** Staff can stamp this order with one tap (loyalty was on when it came). */ stamp?: boolean;
  /** A table order with no number, loyalty on: staff can type the guest's WhatsApp number to stamp it. */ stampByPhone?: boolean;
  /** A group order: its stamp also stamps this many other guests' cards (names never come to staff). */ groupStamps?: number;
  /** The guest's countdown after a confirm, in minutes (`ri`). */ readyInMinutes?: number;
  /** Opened from the guest's cancel notification (pager-sw.js); `receivedAt` is 0 when this phone no longer had the order. */ cancelled?: boolean };
/** What Confirm or Stamp sends about the guests: a typed number (it goes on a card with the order's name), the other group
 *  guests staff counted, and staff's word that the bill reached the owner's minimum. */
export type StampGuest = { phone?: string; firstName?: string; group?: number; meetsMinimum?: boolean };
/** Marks the order on the server, and with `stamp` asks Confirm to stamp it too; false when nothing was saved. The owner app
 *  and the cashier screen each pass their own route. */
export type MarkPagerOrder = (orderId: string, action: "done" | "ignore", stamp?: StampGuest) => Promise<false | ConfirmOutcome>;
/** Stamps a confirmed order on the server with this retry key (after an undo, a refusal staff can answer, or a failed try). */
export type StampPagerOrder = (orderId: string, idempotencyKey: string, guest?: StampGuest) => Promise<StampOutcome>;
/** The two steps after Confirm's stamp: undo it, or stamp the group guests staff counted. An error code when it failed. */
export type OrderStampStep = (orderId: string, step: "undo-stamp" | "stamp-group", body: { eventId: string } | { group: number }) => Promise<{ ok: true; groupStamped?: number | undefined } | { ok: false; error: string }>;

/** Staff can mark an order ready or cancel it for a day, as the server does. */
export const MADE_FOR_MS = 24 * 3_600_000;

const text = (value: unknown, max: number) => typeof value === "string" ? clipWords(value, max) : "";

/** Reads `#order=<base64url JSON>`; anything that does not look like an order is ignored. */
export function readPagerOrder(hash: string): PagerOrder | null {
  const match = /^#order=([A-Za-z0-9_-]{1,12000})$/.exec(hash);
  if (!match) return null;
  try {
    const base64 = match[1]!.replace(/-/g, "+").replace(/_/g, "/");
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    return cleanPagerOrder(JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>);
  } catch {
    return null;
  }
}

/** An amount in minor units as a priced order carries it. */
const minor = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0 && (value as number) < 1e9;
/** Keeps only the order fields this app knows, in their limits. Also used for orders kept on the phone (order-history/). */
export function cleanPagerOrder(raw: Record<string, unknown>): PagerOrder {
  const items = Array.isArray(raw.items) ? raw.items.slice(0, 40).flatMap((item): PagerOrderItem[] => {
    if (!item || typeof item !== "object") return [];
    const entry = item as Record<string, unknown>;
    const options = Array.isArray(entry.o) ? entry.o.slice(0, 8).map((option) => text(option, 60)).filter(Boolean) : [];
    const quantity = Number(entry.q);
    const problem = entry.x === "gone" || entry.x === "sold_out" || entry.x === "option" || entry.x === "not_on_menu" ? entry.x as NonNullable<PagerOrderItem["x"]> : null;
    return [{ n: text(entry.n, 120), q: Number.isInteger(quantity) && quantity > 0 && quantity < 100 ? quantity : 1, ...(options.length ? { o: options } : {}),
      ...(problem ? { x: problem } : minor(entry.p) ? { p: entry.p } : {}) }];
  }) : [];
  const offerList = Array.isArray(raw.offers) ? raw.offers.slice(0, 5).map((line) => text(line, 80)) : [];
  const offers = offerList.filter(Boolean);
  const offerMinors = offers.length && offers.length === offerList.length && Array.isArray(raw.offerMinors) && raw.offerMinors.length === offers.length && raw.offerMinors.every(minor)
    ? raw.offerMinors as number[] : null;
  const priced = raw.prices && typeof raw.prices === "object" ? raw.prices as Record<string, unknown> : null;
  const prices = priced && ["subtotal", "service", "tax", "delivery", "total"].every((key) => minor(priced[key])) && typeof priced.currency === "string" && /^[A-Z]{3}$/.test(priced.currency)
    ? { subtotal: priced.subtotal as number, service: priced.service as number, tax: priced.tax as number, delivery: priced.delivery as number, total: priced.total as number, currency: priced.currency } : null;
  const receivedAt = Number(raw.receivedAt);
  const id = typeof raw.id === "string" && /^[0-9a-f-]{36}$/.test(raw.id) ? raw.id : null;
  const mode = raw.mode === "delivery" || raw.mode === "pickup" ? raw.mode : null;
  const phone = typeof raw.phone === "string" && /^\d{7,15}$/.test(raw.phone) ? raw.phone : null;
  const details = mode ? text(raw.details, 200) : "";
  const building = mode === "delivery" ? text(raw.building, 100) : "";
  const instructions = mode === "delivery" ? text(raw.instructions, 100) : "";
  return { table: text(raw.table, 12), name: text(raw.name, 40), items, note: text(raw.note, 100), truncated: Math.max(0, Math.min(40, Number(raw.truncated) || 0)), receivedAt: Number.isFinite(receivedAt) ? receivedAt : Date.now(),
    ...(id ? { id } : {}), ...(raw.flagged === true ? { flagged: true } : {}), ...(raw.repeat === true ? { repeat: true } : {}),
    ...(mode ? { mode } : {}), ...(phone ? { phone } : {}), ...(details ? { details } : {}), ...(building ? { building } : {}), ...(instructions ? { instructions } : {}), ...(phone && id && raw.stamp === true ? { stamp: true } : {}), ...(offers.length ? { offers } : {}),
    ...(offerMinors ? { offerMinors } : {}), ...(prices ? { prices } : {}),
    ...(!mode && !phone && id && raw.stampByPhone === true ? { stampByPhone: true } : {}),
    ...(!mode && id && Number.isInteger(raw.groupStamps) && (raw.groupStamps as number) > 0 && (raw.groupStamps as number) <= 30 ? { groupStamps: raw.groupStamps as number } : {}),
    ...(id && Number.isInteger(raw.readyInMinutes) && (raw.readyInMinutes as number) > 0 && (raw.readyInMinutes as number) <= 240 ? { readyInMinutes: raw.readyInMinutes as number } : {}),
    ...(raw.cancelled === true ? { cancelled: true } : {}) };
}

/** The `#order=` part for an order kept on this phone, so order history can open its card again (Done, Stamp). */
export function pagerOrderHash(order: PagerOrder): string {
  const bytes = new TextEncoder().encode(JSON.stringify(order));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `#order=${btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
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

/** `pageUrl` is any address under the order's `/owner/businesses/<id>/pages/<id>` (the cashier screen passes its route base), so the
 * card reads that business's late-order minutes; it defaults to the current address. */
export function PagerOrderCard({ locale, onMark, onStamp, onStep, made, pageUrl }: { locale: "en" | "ar"; onMark?: MarkPagerOrder; onStamp?: StampPagerOrder | undefined;
  onStep?: OrderStampStep | undefined; /** Ready and Cancel on a confirmed order, and the check as the card opens. */ made?: MadeCalls | undefined; pageUrl?: string }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [order, setOrder] = useState<PagerOrder | null>(() => readPagerOrder(location.hash));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => { setOrder(readPagerOrder(location.hash)); setFailed(false); }, [location.hash]);
  const ar = locale === "ar";
  const card = useOrderCard({ ar, order, opened: readPagerOrder(location.hash), resetKey: location.hash, checkKey: location.key, onStamp, onStep, made, lateUrl: pageUrl ?? location.pathname });
  // Opened from counter mode's list or order history further down the page: bring the card into view.
  const section = useRef<HTMLElement>(null);
  useEffect(() => { if (order) section.current?.scrollIntoView?.({ block: "start" }); }, [order]);
  if (!order) return null;
  const close = () => { setOrder(null); navigate(`${location.pathname}${location.search}`, { replace: true }); };
  // Done frees the table's place under the 3-waiting limit; Ignore marks it fake, tells the guest's page it was not accepted, and flags that phone's next orders.
  const mark = async (action: "done" | "ignore") => {
    if (!order.id || !onMark || busy) return;
    card.touch();
    setBusy(true); setFailed(false);
    const answer = await onMark(order.id, action, action === "done" ? card.askStamp() : undefined).catch(() => false as const);
    setBusy(false);
    if (answer === false) { setFailed(true); return; }
    markKeptOrder(order.id, answeredState(action, answer));
    markAnswered(order.id);
    card.noteAnswer(answer);
    if (!answer.already && !answer.stamp) close();
  };
  const { status, stampedBefore, stamped, cancelled, main, ignore, confirmed, canStamp, typed, isConfirmed, cancelledHere, lateOrder, lateMinutes, now, readyAt, gotAt } = card;
  const chat = order.phone ? whatsappLink(order.phone) : null;
  const call = order.phone ? callLink(order.phone) : null;
  const time = new Date(order.receivedAt).toLocaleTimeString(ar ? "ar-EG" : "en-GB", { hour: "2-digit", minute: "2-digit" });
  return (
    <section ref={section} aria-labelledby="pager-order-title" className="mb-5 grid scroll-mt-20 gap-3 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="grid gap-0.5">
          <h2 id="pager-order-title" className="flex flex-wrap items-center gap-2 text-base font-semibold">
            {orderHeading(order, locale)}
            {lateOrder && isLate(lateOrder, lateMinutes) && <LateBadge locale={locale} />}
          </h2>
          {order.receivedAt > 0 && <p className="text-xs text-muted-foreground">{ar ? `وصل الساعة ${time}` : `Received at ${time}`}</p>}
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={close}>{ar ? "إغلاق" : "Close"}</Button>
      </div>
      {(!order.cancelled || order.items.length > 0) && <OrderLines order={order} locale={locale} />}
      {order.phone && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span><span className="font-medium">{ar ? "رقم العميل: " : "Guest's number: "}</span><span dir="ltr">{order.phone}</span></span>
          {chat && <a className={buttonVariants({ size: "sm", variant: "outline" })} href={chat} target="_blank" rel="noreferrer">{ar ? "واتساب" : "WhatsApp"}</a>}
          {call && <a className={buttonVariants({ size: "sm", variant: "outline" })} href={call}>{ar ? "اتصال" : "Call"}</a>}
        </div>
      )}
      <OrderWarnings order={order} ar={ar} />
      {status && <p role="status" className="rounded-md bg-muted p-2 text-sm">{status}</p>}
      {stampedBefore && !stamped && !cancelled && main !== "show-stamp" && !confirmed && <p className="text-sm">{ar ? "تم ختم بطاقة الولاء لهذا الطلب بالفعل." : "The loyalty stamp for this order was already given."}</p>}
      <GroupStamps card={card} />
      <LoyaltyNumberForm card={card} onConfirm={() => void mark("done")} />
      {order.id && onMark && main && (
        <div className="grid gap-1.5">
          {canStamp && (order.stamp || typed) && !stampedBefore && <p className="text-xs text-muted-foreground">{ar ? "التأكيد يضيف ختم الولاء لهذا الرقم أيضًا." : "Confirm also adds this number's loyalty stamp."}</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" disabled={busy} onClick={() => void mark("done")}>{main === "show-stamp" ? (ar ? "عرض الختم" : "Show the stamp") : (ar ? "تأكيد الطلب" : "Confirm order")}</Button>
            {ignore && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void mark("ignore")}>{ar ? "تجاهل (طلب وهمي)" : "Ignore (fake order)"}</Button>}
          </div>
        </div>
      )}
      <StampResult card={card} />
      <StampRetry card={card} />
      {order.id && made && isConfirmed && Date.now() - order.receivedAt < MADE_FOR_MS && (
        <div className="grid gap-2 border-t pt-3">
          <ReadyStep key={order.id} ar={ar} order={order} ready={made.ready} readyAt={readyAt ?? (now?.ready ? 1 : undefined)} gotAt={gotAt ?? (now?.received ? 1 : undefined)} />
        </div>
      )}
      {order.id && made && (isConfirmed || cancelledHere) && Date.now() - order.receivedAt < MADE_FOR_MS && (
        <CancelStep ar={ar} order={order} cancel={made.cancel} onCancelled={card.cancelledNow} />
      )}
      {failed && <p role="alert" className="text-sm text-destructive">{ar ? "لم يُحفظ. حاول مرة أخرى." : "Not saved. Try again."}</p>}
    </section>
  );
}
