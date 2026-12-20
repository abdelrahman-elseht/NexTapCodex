// Owner card for one pager order opened from its notification. Owns reading the order from the address's `#order=`
// part (put there by public/pager-sw.js; never sent to a server) and its copy. The workspace shows it only after the
// owner's sign-in and access to the page are confirmed. NexTap stores no order content; Done and Ignore mark the
// order's limit row (domain/pager-order-guard.ts) through the route the caller passes. A delivery or pickup order shows the
// guest's WhatsApp number from the notification, and a one-tap Stamp (domain/loyalty-guest.ts) when the business has loyalty on;
// a table order with no number (loyalty on) lets staff type the guest's WhatsApp number to stamp it. Stamping also marks the
// order done on the server, so the card drops Done and Ignore (one write saved per stamped order). After a stamp, the
// WhatsApp button (counter/share-card.tsx) opens a chat to the guest's number with the thank-you message typed in.
// Owner, Dec 20: an order with the guest's number gets its stamp from Confirm itself (routes/order-confirm.ts), so the card
// has no separate Stamp button for it; the Stamp button stays for a table order (number typed), a group order, a stamp the
// confirm could not try (no cashier signed in), and the minimum tick. A confirmed order of today can be cancelled from the
// card (not received): its stamp is taken back where it still can be.
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button, buttonVariants } from "@/apps/shared/components/ui/button";
import { clipWords } from "../clip-words";
import { callLink, latinDigits, stampsTowardNext, whatsappLink, type OrderStampAnswer } from "./guest-card-share";
import { ShareCard } from "./counter/share-card";
import { OrderLines, orderHeading } from "./order-lines";
import { isLate, useLateMinutes, useLateTick } from "../counter-ring/late";
import { LateBadge } from "../counter-ring/late-badge";
import { counterRingWanted } from "../counter-ring/flag";
import { ReadyControls } from "./order-ready";
import { noteReadyMark, readyMark, type ReadyMark } from "../order-history/ready-marks";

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
  /** The order's number of the day (`n`), to call out (owner, Dec 20). */ orderNo?: number;
  /** The guest's countdown after a confirm, in minutes (`ri`): the longest item preparation time plus the owner's buffer. */ readyInMinutes?: number };
/** Another phone closed the order first: who confirmed it, or the guest said a waiter took it by hand, or staff cancelled it. */
export type MarkAlready = { by: string; guestCancelled: boolean; staffCancelled?: boolean };
export type OrderStampCard = { firstName: string | null; stamps: number; stampsNeeded: number; rewardsReady: number };
export type StampDone = { card: OrderStampCard; link?: string | null | undefined; freeLink?: string | null | undefined; reward?: string | undefined; place?: string | undefined };
/** What a mark answered: another phone's earlier confirm, or, with this confirm, the stamp it gave or why it gave none.
 *  Empty when the confirm tried no stamp (no number, a group order, no cashier signed in, an older Worker). */
export type MarkAnswer = { already?: MarkAlready; stamp?: StampDone; noStamp?: { error: string; nextStampAt?: string | null } };
/** Marks the order on the server; false when it did not work. The owner app and the cashier screen each pass their own route. */
export type MarkPagerOrder = (orderId: string, action: "done" | "ignore" | "ready" | "done_ready") => Promise<false | MarkAnswer>;
/** Cancels a confirmed order on the server (routes: .../orders/<id>/cancel) and says how many of its stamps went back. */
export type CancelPagerOrder = (orderId: string) => Promise<{ ok: true; stampsRemoved: number; stampsKept: number } | { ok: false; error: string }>;
/** Stamps the order on the server with this retry key. `guest` is the number staff typed for a table order (it goes on a
 *  card with the order's name). `link` is the guest's private card address, when one could be made; `freeLink` the guest's
 *  free-item page, once a free item is ready. */
export type StampPagerOrder = (orderId: string, idempotencyKey: string, guest?: { phone?: string; firstName?: string; group?: number; meetsMinimum?: boolean }) => Promise<
  ({ ok: true } & StampDone) | { ok: false; error: string; nextStampAt?: string | null }>;

/** A confirm's answer from either route (204 reads as undefined): `toStamp` turns the stamp part into the card's view. */
export function readMarkAnswer(json: unknown, toStamp: (stamp: OrderStampAnswer) => StampDone): MarkAnswer {
  const body = json && typeof json === "object" ? json as Record<string, unknown> : {};
  const already = body.already && typeof body.already === "object" ? body.already as MarkAlready : null;
  const stamp = body.stamp && typeof body.stamp === "object" && (body.stamp as { card?: unknown }).card ? toStamp(body.stamp as OrderStampAnswer) : null;
  const noStamp = body.noStamp && typeof body.noStamp === "object" && typeof (body.noStamp as { error?: unknown }).error === "string"
    ? body.noStamp as { error: string; nextStampAt?: string | null } : null;
  return { ...(already ? { already } : {}), ...(stamp ? { stamp } : {}), ...(noStamp ? { noStamp } : {}) };
}

/** Refusals of a confirm's stamp that a second tap would not change: the card shows the reason and no Stamp button. */
const FINAL_NO_STAMP = new Set(["too_soon", "below_minimum", "cashier_daily_cap", "loyalty_off", "already_stamped", "order_cancelled", "order_not_found", "minimum_confirm_required"]);

/** Received on this phone's calendar day: the card offers Cancel only for today's orders (owner, Dec 20). */
const receivedToday = (at: number) => new Date(at).toDateString() === new Date().toDateString();

const newStampKey = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9_-]/g, "");

/** Puts Done, Ignored or Stamped on this phone's copy of the order; the history code loads only when it is used. */
const markKeptOrder = (id: string, state: "done" | "ignored" | "stamped" | "cancelled") =>
  void import("../order-history/store").then((history) => history.markKeptOrder(id, state)).catch(() => undefined);

/** Tells counter mode (when this phone uses it) that the order was answered, so its list stops showing Late. */
const markAnswered = (id: string) => { if (counterRingWanted()) void import("../counter-ring/store").then((store) => store.markOrderAnswered(id)).catch(() => undefined); };

/** Orders this phone already marked Done, Ignored or Stamped (order history keeps the mark) are answered even when the card is opened later. */
const keptAnswer = (id: string) => import("../order-history/store").then((history) => history.keptOrderState(id)).catch(() => undefined);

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
    ...(id && Number.isInteger(raw.orderNo) && (raw.orderNo as number) > 0 && (raw.orderNo as number) < 100000 ? { orderNo: raw.orderNo as number } : {}),
    ...(id && Number.isInteger(raw.readyInMinutes) && (raw.readyInMinutes as number) > 0 && (raw.readyInMinutes as number) <= 240 ? { readyInMinutes: raw.readyInMinutes as number } : {}) };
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
export function PagerOrderCard({ locale, onMark, onStamp, onCancel, pageUrl }: { locale: "en" | "ar"; onMark?: MarkPagerOrder; onStamp?: StampPagerOrder | undefined;
  onCancel?: CancelPagerOrder | undefined; pageUrl?: string }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [order, setOrder] = useState<PagerOrder | null>(() => readPagerOrder(location.hash));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [already, setAlready] = useState<MarkAlready | null>(null);
  useEffect(() => { setOrder(readPagerOrder(location.hash)); setFailed(false); setAlready(null); }, [location.hash]);
  // The guest's pager on this phone: when it confirmed the order (the countdown) and marked it ready (owner, Dec 20).
  const [readyState, setReadyState] = useState<ReadyMark>({});
  useEffect(() => { const id = readPagerOrder(location.hash)?.id; setReadyState(id ? readyMark(id) : {}); }, [location.hash]);
  // Late: the order is unanswered (not marked on this phone, not just answered here) and waited past the owner's minutes.
  const [answeredAt, setAnsweredAt] = useState<number | undefined>(undefined);
  // This phone's mark for the order (order history), so a card opened again knows it was confirmed or cancelled.
  const [kept, setKept] = useState<"done" | "ignored" | "stamped" | "cancelled" | undefined>(undefined);
  useEffect(() => {
    setAnsweredAt(undefined); setKept(undefined);
    const id = readPagerOrder(location.hash)?.id;
    if (!id) return;
    let current = true;
    void keptAnswer(id).then((state) => { if (current && state) { setAnsweredAt(Date.now()); setKept(state); } });
    return () => { current = false; };
  }, [location.hash]);
  const lateUrl = pageUrl ?? location.pathname;
  const minutesOf = useLateMinutes([lateUrl]);
  const lateOrder = order ? { at: order.receivedAt, answeredAt, url: lateUrl } : null;
  useLateTick(lateOrder ? [lateOrder] : [], minutesOf);
  const stampKey = useRef(newStampKey());
  const [stamping, setStamping] = useState(false);
  const [stamped, setStamped] = useState<{ card: OrderStampCard; link?: string | null | undefined; freeLink?: string | null | undefined; reward?: string | undefined; place?: string | undefined } | null>(null);
  const [stampError, setStampError] = useState("");
  const [confirmMin, setConfirmMin] = useState(false);
  // Confirmed from this card: the stamp the confirm gave, or why it gave none (noStamp).
  const [confirmed, setConfirmed] = useState(false);
  const [noStamp, setNoStamp] = useState<{ error: string; nextStampAt?: string | null } | null>(null);
  // Cancel: asking (the second tap confirms), sending, then what happened.
  const [cancelStep, setCancelStep] = useState<"idle" | "asking" | "sending">("idle");
  const [cancelDone, setCancelDone] = useState<{ stampsRemoved: number; stampsKept: number } | null>(null);
  const [cancelError, setCancelError] = useState("");
  // The number staff type for a table order; after its stamp it is the number the WhatsApp button opens.
  const [guestPhone, setGuestPhone] = useState("");
  // A group order: how many of the other guests' cards staff approve (none until they count who is at the table).
  const [group, setGroup] = useState(0);
  useEffect(() => { setStamped(null); setStampError(""); setGuestPhone(""); setGroup(0); setConfirmed(false); setNoStamp(null); setConfirmMin(false);
    setCancelStep("idle"); setCancelDone(null); setCancelError(""); stampKey.current = newStampKey(); }, [location.hash]);
  // Opened from counter mode's list or order history further down the page: bring the card into view.
  const card = useRef<HTMLElement>(null);
  useEffect(() => { if (order) card.current?.scrollIntoView?.({ block: "start" }); }, [order]);
  if (!order) return null;
  const ar = locale === "ar";
  const close = () => { setOrder(null); navigate(`${location.pathname}${location.search}`, { replace: true }); };
  // Done frees the table's place under the 3-waiting limit; Ignore marks it fake, tells the guest's page it was not accepted, and flags that phone's next orders.
  // "done_ready" (Ready now): confirmed and ready at once, for an order made on the spot (owner, Dec 20)
  const mark = async (action: "done" | "ignore" | "done_ready") => {
    if (!order.id || !onMark || busy) return;
    setBusy(true); setFailed(false);
    const answer = await onMark(order.id, action).catch(() => false as const);
    setBusy(false);
    if (answer === false) { setFailed(true); return; }
    markKeptOrder(order.id, answer.stamp ? "stamped" : action === "ignore" ? "ignored" : "done");
    if (action !== "ignore" && !answer.already) {
      const at = Date.now();
      const next = { confirmedAt: at, ...(action === "done_ready" ? { readyAt: at } : {}) };
      noteReadyMark(order.id, next); setReadyState(next);
    }
    markAnswered(order.id);
    setAnsweredAt(Date.now());
    // First tap wins: a later phone is told who confirmed it instead of closing silently.
    if (answer.already) { setAlready(answer.already); return; }
    if (action === "ignore") { close(); return; }
    // The confirm gave the stamp: the card stays for the WhatsApp message.
    if (answer.stamp) { setConfirmed(true); setStamped(answer.stamp); return; }
    if (answer.noStamp) {
      setConfirmed(true); setNoStamp(answer.noStamp);
      if (answer.noStamp.error === "minimum_confirm_required") setConfirmMin(true);
      return;
    }
    // No stamp tried: the card stays when staff can still stamp it by hand, or when the order has a countdown, so Ready is
    // at hand (the guest's pager, owner Dec 20).
    if ((onStamp && (order.stamp || order.stampByPhone)) || (order.readyInMinutes && action === "done")) { setConfirmed(true); return; }
    close();
  };
  // Ready: the guest's page turns green and their phone is notified (routes/order-confirm.ts answerOrder)
  const ready = async () => {
    if (!order.id || !onMark) return false;
    const answer = await onMark(order.id, "ready").catch(() => false as const);
    if (answer === false) return false;
    const next = { ...readyState, readyAt: Date.now() };
    noteReadyMark(order.id, next); setReadyState(next);
    return true;
  };
  const cancelOrder = async () => {
    if (!order.id || !onCancel || cancelStep === "sending") return;
    setCancelStep("sending"); setCancelError("");
    const answer = await onCancel(order.id).catch(() => ({ ok: false as const, error: "offline" }));
    if (!answer.ok) { setCancelStep("idle"); setCancelError(cancelProblem(answer.error, ar)); return; }
    setCancelStep("idle"); setCancelDone(answer); setConfirmMin(false); setStampError("");
    markKeptOrder(order.id, "cancelled");
  };
  const typed = latinDigits(guestPhone).replace(/[^\d+]/g, "");
  // meetsMinimum: staff confirmed the bill reached the owner's minimum, after the Worker said this order has no total on file
  const stamp = async (meetsMinimum = false) => {
    if (!order.id || !onStamp || stamping) return;
    if (order.stampByPhone && !/^\+?\d{7,15}$/.test(typed)) { setStampError(stampProblem("invalid_phone", ar)); return; }
    setStamping(true); setStampError(""); setConfirmMin(false);
    const guest = { ...(order.stampByPhone ? { phone: typed, ...(order.name ? { firstName: order.name } : {}) } : {}), ...(group > 0 ? { group } : {}),
      ...(meetsMinimum ? { meetsMinimum: true } : {}) };
    const answer = await onStamp(order.id, stampKey.current, guest).catch(() => ({ ok: false as const, error: "offline" }));
    setStamping(false);
    // A dropped connection keeps the key, so a second tap still gives one stamp.
    if (answer.ok || answer.error !== "offline") stampKey.current = newStampKey();
    if (answer.ok) { setStamped(answer); markKeptOrder(order.id, "stamped"); markAnswered(order.id); setAnsweredAt(Date.now()); return; }
    // The guest cancelled it: the card says so and offers no stamp, as after Confirm (Dec 13)
    if (answer.error === "order_cancelled") { setAlready({ by: "", guestCancelled: true }); return; }
    if (answer.error === "minimum_confirm_required") setConfirmMin(true);
    setStampError(stampProblem(answer.error, ar, "nextStampAt" in answer ? answer.nextStampAt : null));
  };
  // A guest-cancelled order offers no stamp (owner, Dec 13: staff tried to stamp one), nor one staff cancelled (Dec 20)
  const staffCancelled = Boolean(cancelDone || already?.staffCancelled || kept === "cancelled");
  const cancelled = Boolean(already?.guestCancelled) || staffCancelled;
  const isConfirmed = confirmed || Boolean(stamped) || kept === "done" || kept === "stamped" || Boolean(already && !already.guestCancelled);
  // The plain Stamp button: before the confirm only for a group order; after it only when the confirm tried no stamp, or
  // its stamp failed in a way a second tap may fix. A table order keeps its number form, as before.
  const plainStamp = Boolean(order.stamp) && !order.groupStamps;
  const showStamp = Boolean((order.stamp || order.stampByPhone) && onStamp && !cancelled && (stamped || !plainStamp
    || (isConfirmed && !(noStamp && FINAL_NO_STAMP.has(noStamp.error)))));
  const canCancel = Boolean(order.id && onCancel && isConfirmed && !cancelled && receivedToday(order.receivedAt));
  const chat = order.phone ? whatsappLink(order.phone) : null;
  const call = order.phone ? callLink(order.phone) : null;
  const sharePhone = order.phone ?? (order.stampByPhone ? typed : "");
  const time = new Date(order.receivedAt).toLocaleTimeString(ar ? "ar-EG" : "en-GB", { hour: "2-digit", minute: "2-digit" });
  return (
    <section ref={card} aria-labelledby="pager-order-title" className="mb-5 grid scroll-mt-20 gap-3 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="grid gap-0.5">
          <h2 id="pager-order-title" className="flex flex-wrap items-center gap-2 text-base font-semibold">
            {orderHeading(order, locale)}
            {order.orderNo ? <span className="rounded bg-muted px-1.5 text-sm tabular-nums" dir="ltr">#{order.orderNo}</span> : null}
            {lateOrder && isLate(lateOrder, minutesOf(lateUrl)) && <LateBadge locale={locale} />}
          </h2>
          <p className="text-xs text-muted-foreground">{ar ? `وصل الساعة ${time}` : `Received at ${time}`}</p>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={close}>{ar ? "إغلاق" : "Close"}</Button>
      </div>
      <OrderLines order={order} locale={locale} />
      {order.phone && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span><span className="font-medium">{ar ? "رقم الضيف: " : "Guest's number: "}</span><span dir="ltr">{order.phone}</span></span>
          {chat && <a className={buttonVariants({ size: "sm", variant: "outline" })} href={chat} target="_blank" rel="noreferrer">{ar ? "واتساب" : "WhatsApp"}</a>}
          {call && <a className={buttonVariants({ size: "sm", variant: "outline" })} href={call}>{ar ? "اتصال" : "Call"}</a>}
        </div>
      )}
      {order.flagged && <p role="note" className="rounded-md bg-amber-100 p-2 text-sm text-amber-950">{ar ? "تحقق قبل التحضير: هذا الهاتف تجاهل الموظفون طلبًا منه أو تجاوز حد الطلبات اليوم." : "Check before you make it: staff ignored an order from this phone, or it kept hitting the order limit, today."}</p>}
      {order.repeat && (
        <p role="note" className="rounded-md bg-amber-100 p-2 text-sm text-amber-950">
          {ar
            ? `قد يكون طلبًا مكررًا: نفس الأصناف وصلت ${order.mode ? "من نفس الرقم" : "من هذه الطاولة"} خلال آخر 10 دقائق. تأكد قبل التحضير.`
            : `Possible repeat: the same items came ${order.mode ? "from this number" : "from this table"} in the last 10 minutes. Check before making it.`}
        </p>
      )}
      {already && <p role="status" className="rounded-md bg-muted p-2 text-sm">{already.guestCancelled
        ? (ar ? "ألغى الضيف هذا الطلب قبل تأكيده. لا تحضّره." : "The guest cancelled this order before it was confirmed. Don't make it.")
        : already.staffCancelled ? (ar ? "ألغى الموظفون هذا الطلب بعد تأكيده." : "Staff cancelled this order after confirming it.")
        : already.by ? (ar ? `تم التأكيد بالفعل من ${already.by}.` : `Already confirmed by ${already.by}.`) : (ar ? "تم التأكيد بالفعل من هاتف آخر." : "Already confirmed on another phone.")}</p>}
      {order.id && onMark && !stamped && !already && !confirmed && !cancelled && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" disabled={busy} onClick={() => void mark("done")}>{ar ? "تأكيد الطلب" : "Confirm order"}</Button>
          <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => void mark("done_ready")}>{ar ? "جاهز على طول" : "Ready now"}</Button>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void mark("ignore")}>{ar ? "تجاهل (طلب وهمي)" : "Ignore (fake order)"}</Button>
        </div>
      )}
      {order.groupStamps && (order.stamp || order.stampByPhone) && onStamp && !stamped && !cancelled ? (
        // Each other guest's card is stamped only when staff count them here; the rest of the group gets nothing.
        <div className="grid gap-1.5 rounded-md border border-amber-300 p-3">
          <p className="text-sm font-medium">{ar ? `طلب جماعي: ${order.groupStamps} من الضيوف الآخرين أضافوا أرقامهم.`
            : `Group order: ${order.groupStamps} other ${order.groupStamps === 1 ? "guest" : "guests"} added a number.`}</p>
          <p className="text-xs text-muted-foreground">{ar ? "اختم فقط للضيوف الموجودين على الطاولة. العدد يبدأ من صفر."
            : "Stamp only the guests you can see at the table. It starts at zero."}</p>
          <div className="flex items-center gap-3">
            <Button type="button" size="sm" variant="outline" aria-label={ar ? "أقل" : "Fewer"} disabled={group === 0} onClick={() => setGroup(group - 1)}>−</Button>
            <span className="min-w-28 text-center text-sm tabular-nums" aria-live="polite">{ar ? `${group} بطاقات إضافية` : `${group} more ${group === 1 ? "card" : "cards"}`}</span>
            <Button type="button" size="sm" variant="outline" aria-label={ar ? "أكثر" : "More"} disabled={group >= order.groupStamps} onClick={() => setGroup(group + 1)}>+</Button>
          </div>
        </div>
      ) : null}
      {order.id && onMark && isConfirmed && !cancelled && (confirmed || stamped || kept === "done" || kept === "stamped") && (
        <ReadyControls ar={ar} order={order} mark={readyState} onReady={ready} />)}
      {noStamp && !stamped && !cancelled && (
        <p role="status" className="rounded-md bg-muted p-2 text-sm">{(ar ? "تم تأكيد الطلب بدون ختم. " : "Order confirmed, no stamp. ")
          + stampProblem(noStamp.error, ar, noStamp.nextStampAt)}</p>)}
      {showStamp && (stamped ? (
        <div className="grid gap-2 rounded-md border p-3" aria-live="polite">
          <p className="text-sm font-medium">{ar ? `تم الختم: ${stampsTowardNext(stamped.card)} من ${stamped.card.stampsNeeded}` : `Stamped: ${stampsTowardNext(stamped.card)} of ${stamped.card.stampsNeeded}`}
            {stamped.card.rewardsReady > 0 ? (ar ? " · الهدية جاهزة" : " · free item ready") : ""}</p>
          <p className="text-xs text-muted-foreground">{ar ? "تم تأكيد الطلب وختم بطاقة الضيف." : "The order is confirmed and the guest's card stamped."}</p>
          {sharePhone && <ShareCard ar={ar} phone={sharePhone} card={{ ...stamped.card, firstName: stamped.card.firstName ?? (order.name || null) }}
            reward={stamped.reward} place={stamped.place} link={stamped.link} freeLink={stamped.freeLink} />}
        </div>
      ) : order.stampByPhone ? (
        <form className="grid gap-1.5 rounded-md border p-3" onSubmit={(event) => { event.preventDefault(); void stamp(); }}>
          <label htmlFor="stamp-guest-phone" className="text-sm font-medium">{ar ? "بطاقة الولاء: رقم واتساب الضيف" : "Loyalty card: guest's WhatsApp number"}</label>
          <p className="text-xs text-muted-foreground">{ar ? "اسأل الضيف عن رقمه على واتساب لإضافة ختم لهذا الطلب." : "Ask the guest for their WhatsApp number to add a stamp for this order."}</p>
          <input id="stamp-guest-phone" type="tel" inputMode="tel" autoComplete="off" dir="ltr" maxLength={20} value={guestPhone}
            onChange={(event) => setGuestPhone(event.target.value)} placeholder="01xxxxxxxxx"
            className="h-11 rounded-md border bg-background px-3 text-base tabular-nums" />
          <Button type="submit" size="sm" variant="secondary" className="justify-self-start" disabled={stamping || !typed}>{ar ? "ختم بطاقة الولاء" : "Stamp loyalty card"}</Button>
        </form>
      ) : (
        <div className="grid gap-1.5 rounded-md border p-3">
          <p className="text-xs text-muted-foreground">{ar ? "اختم فقط إذا كان الرقم هو نفسه رقم محادثة الضيف على واتساب." : "Stamp only if this number matches the guest's WhatsApp chat."}</p>
          <Button type="button" size="sm" variant="secondary" className="justify-self-start" disabled={stamping} onClick={() => void stamp()}>{ar ? "ختم بطاقة الولاء" : "Stamp loyalty card"}</Button>
        </div>
      ))}
      {stampError && <p role="alert" className="text-sm text-destructive">{stampError}</p>}
      {confirmMin && !stamped && !cancelled && (
        <Button type="button" size="sm" variant="secondary" className="justify-self-start" disabled={stamping} onClick={() => void stamp(true)}>
          {ar ? "الفاتورة وصلت للحد الأدنى، اختم" : "The bill reached the minimum, stamp"}</Button>)}
      {failed && <p role="alert" className="text-sm text-destructive">{ar ? "لم يُحفظ. حاول مرة أخرى." : "Not saved. Try again."}</p>}
      {cancelDone ? (
        <p role="status" className="rounded-md bg-muted p-2 text-sm">{cancelDone.stampsKept > 0
          ? (ar ? "تم إلغاء الطلب. الختم باقٍ على بطاقة الضيف لأن الضيف أخذ هدية أو ختمًا أحدث بعده. يمكن للمالك تعديل العدد من الولاء."
            : "Order cancelled. The stamp stays on the guest's card because a free item or a newer stamp came after it. The owner can fix the count in Loyalty.")
          : cancelDone.stampsRemoved > 0 ? (ar ? "تم إلغاء الطلب وسحب الختم." : "Order cancelled and its stamp taken back.")
            : (ar ? "تم إلغاء الطلب." : "Order cancelled.")}</p>
      ) : staffCancelled ? (
        <p role="status" className="rounded-md bg-muted p-2 text-sm">{ar ? "هذا الطلب ملغي." : "This order is cancelled."}</p>
      ) : canCancel && (cancelStep === "idle" ? (
        <Button type="button" size="sm" variant="ghost" className="justify-self-start text-destructive" onClick={() => setCancelStep("asking")}>
          {ar ? "إلغاء الطلب (لم يُستلم)" : "Cancel order (not received)"}</Button>
      ) : (
        <div className="grid gap-2 rounded-md border border-destructive/40 p-3">
          <p className="text-sm">{ar ? "إلغاء هذا الطلب؟ يُسحب ختم الولاء الخاص به أيضًا. يبقى الطلب محسوبًا في أكثر ساعات الطلبات."
            : "Cancel this order? Its loyalty stamp is taken back too. It still counts in your busiest hours."}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="destructive" disabled={cancelStep === "sending"} onClick={() => void cancelOrder()}>{ar ? "نعم، إلغاء الطلب" : "Yes, cancel order"}</Button>
            <Button type="button" size="sm" variant="outline" disabled={cancelStep === "sending"} onClick={() => setCancelStep("idle")}>{ar ? "إبقاء الطلب" : "Keep order"}</Button>
          </div>
        </div>
      ))}
      {cancelError && <p role="alert" className="text-sm text-destructive">{cancelError}</p>}
    </section>
  );
}

function stampProblem(error: string, ar: boolean, nextStampAt?: string | null): string {
  const at = nextStampAt ? new Date(nextStampAt).toLocaleTimeString(ar ? "ar-EG" : "en-GB", { hour: "2-digit", minute: "2-digit" }) : "";
  const messages: Record<string, [string, string]> = {
    already_stamped: ["This order is already stamped.", "تم ختم هذا الطلب بالفعل."],
    too_soon: [at ? `This guest got a stamp a short while ago. Next stamp from ${at}.` : "This guest got a stamp a short while ago.",
      at ? `حصل هذا الضيف على ختم منذ قليل. الختم التالي من ${at}.` : "حصل هذا الضيف على ختم منذ قليل."],
    cashier_daily_cap: ["You reached today's stamp limit.", "وصلت لحد الأختام اليوم."],
    loyalty_off: ["Loyalty stamps are off. The owner can turn them on.", "أختام الولاء متوقفة. يمكن للمالك تشغيلها."],
    invalid_phone: ["Check the number. Type it as the guest uses it on WhatsApp.", "تأكد من الرقم. اكتبه كما يستخدمه الضيف على واتساب."],
    order_cancelled: ["The guest cancelled this order, so it can't be stamped.", "ألغى الضيف هذا الطلب، لذلك لا يمكن ختمه."],
    below_minimum: ["This order is under the minimum for a stamp, so no stamp is given.", "هذا الطلب أقل من الحد الأدنى للختم، فلا يُعطى ختم."],
    minimum_confirm_required: ["This order has no total on file. Stamp it only if the bill reached your minimum for a stamp.",
      "هذا الطلب ليس له إجمالي مسجل. اختمه فقط إذا وصلت الفاتورة للحد الأدنى للختم."],
    order_not_found: ["This order can no longer be stamped. Orders can be stamped for 24 hours.", "لم يعد ممكنًا ختم هذا الطلب. يمكن ختم الطلبات خلال 24 ساعة."],
    stamp_failed: ["The stamp didn't go through. Tap Stamp to try again.", "لم يتم الختم. اضغط ختم للمحاولة مرة أخرى."],
    offline: ["No connection. Try again.", "لا يوجد اتصال. حاول مرة أخرى."],
  };
  const pair = messages[error];
  return pair ? pair[ar ? 1 : 0] : ar ? "لم يتم الختم. حاول مرة أخرى." : "Not stamped. Try again.";
}

function cancelProblem(error: string, ar: boolean): string {
  const messages: Record<string, [string, string]> = {
    order_not_confirmed: ["Confirm or ignore this order first. Only a confirmed order can be cancelled.", "أكّد الطلب أو تجاهله أولًا. يمكن إلغاء الطلب المؤكد فقط."],
    order_cancelled: ["The guest cancelled this order.", "ألغى الضيف هذا الطلب."],
    order_not_found: ["This order can no longer be cancelled. Orders can be cancelled for 24 hours.", "لم يعد ممكنًا إلغاء هذا الطلب. يمكن إلغاء الطلبات خلال 24 ساعة."],
    offline: ["No connection. Try again.", "لا يوجد اتصال. حاول مرة أخرى."],
  };
  const pair = messages[error];
  return pair ? pair[ar ? 1 : 0] : ar ? "لم يتم الإلغاء. حاول مرة أخرى." : "Not cancelled. Try again.";
}
