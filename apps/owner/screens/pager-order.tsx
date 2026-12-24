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
// while it asks, or offline, it keeps what the notification and this phone know.
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button, buttonVariants } from "@/apps/shared/components/ui/button";
import { clipWords } from "../clip-words";
import { callLink, latinDigits, whatsappLink } from "./guest-card-share";
import { canStampAgain, orderStampKey, stampedText, stampProblem, type ConfirmOutcome, type MarkAlready, type Stamped, type StampOutcome } from "./order-stamp";
import { CancelStep, ReadyStep, type MadeCalls, type OrderNow } from "./order-made";
import { orderSteps } from "./order-steps";
import { ShareCard } from "./counter/share-card";
import { OrderLines, orderHeading } from "./order-lines";
import { isLate, useLateMinutes, useLateTick } from "../counter-ring/late";
import { LateBadge } from "../counter-ring/late-badge";
import { counterRingWanted } from "../counter-ring/flag";
import { KEPT_CHANGED } from "../order-history/changed";
import type { KeptMarks } from "../order-history/store";
import { arCount } from "@/apps/shared/plural";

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

const newStampKey = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9_-]/g, "");

/** Puts Done, Ignored, Stamped or a cancel on this phone's copy of the order; the history code loads only when it is used. */
const markKeptOrder = (id: string, state: "done" | "ignored" | "stamped" | "cancelled" | "guest-cancelled") =>
  void import("../order-history/store").then((history) => state === "guest-cancelled" ? history.markKeptFromWorker({ cancelled: [id] }) : history.markKeptOrder(id, state)).catch(() => undefined);

/** Tells counter mode (when this phone uses it) that the order was answered, so its list stops showing Late. */
const markAnswered = (id: string) => { if (counterRingWanted()) void import("../counter-ring/store").then((store) => store.markOrderAnswered(id)).catch(() => undefined); };

/** Orders this phone already marked Done, Ignored, Stamped or Cancelled (order history keeps the mark) are answered even when the card is opened later. */
const keptMarks = (id: string) => import("../order-history/store").then((history) => history.keptOrderMarks(id)).catch((): KeptMarks => ({}));
/** Staff can mark an order ready or cancel it for a day, as the server does. */
const MADE_FOR_MS = 24 * 3_600_000;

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

const byGuestCancel = (order: PagerOrder | null): MarkAlready | null => order?.cancelled ? { by: "", guestCancelled: true } : null;

/** `pageUrl` is any address under the order's `/owner/businesses/<id>/pages/<id>` (the cashier screen passes its route base), so the
 * card reads that business's late-order minutes; it defaults to the current address. */
export function PagerOrderCard({ locale, onMark, onStamp, onStep, made, pageUrl }: { locale: "en" | "ar"; onMark?: MarkPagerOrder; onStamp?: StampPagerOrder | undefined;
  onStep?: OrderStampStep | undefined; /** Ready and Cancel on a confirmed order, and the check as the card opens. */ made?: MadeCalls | undefined; pageUrl?: string }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [order, setOrder] = useState<PagerOrder | null>(() => readPagerOrder(location.hash));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [already, setAlready] = useState<MarkAlready | null>(() => byGuestCancel(readPagerOrder(location.hash)));
  // The order was confirmed here with a stamp asked: the card stays, to show the stamp and its Undo or why there is none.
  const [confirmed, setConfirmed] = useState(false);
  // This phone stamped the order before (order history opens it again): Confirm would only show that stamp.
  const [keptStamped, setKeptStamped] = useState(false);
  // This phone confirmed it before, or staff cancelled it after a confirm; readyAt: this phone marked it ready.
  const [keptDone, setKeptDone] = useState(false);
  const [keptIgnored, setKeptIgnored] = useState(false);
  const [staffCancelled, setStaffCancelled] = useState(false);
  // Cancelled with this card's own button: CancelStep then says what became of the stamp.
  const [cancelledHere, setCancelledHere] = useState(false);
  const [readyAt, setReadyAt] = useState<number | undefined>(undefined);
  const [gotAt, setGotAt] = useState<number | undefined>(undefined);
  useEffect(() => {
    const next = readPagerOrder(location.hash);
    setOrder(next); setFailed(false); setAlready(byGuestCancel(next)); setConfirmed(false);
  }, [location.hash]);
  // Late: the order is unanswered (not marked on this phone, not just answered here) and waited past the owner's minutes.
  const [answeredAt, setAnsweredAt] = useState<number | undefined>(undefined);
  useEffect(() => {
    setAnsweredAt(undefined);
    setKeptStamped(false); setKeptDone(false); setKeptIgnored(false); setStaffCancelled(false); setCancelledHere(false); setReadyAt(undefined); setGotAt(undefined);
    const id = readPagerOrder(location.hash)?.id;
    if (!id) return;
    let current = true;
    // What can also happen elsewhere: the guest's cancel, ready, received. It is painted on opening and on each new mark.
    const paint = ({ byGuest, readyAt: at, gotAt: got }: KeptMarks) => {
      if (!current) return;
      setReadyAt(at); setGotAt(got);
      if (byGuest || at || got) setAnsweredAt(Date.now());
      if (byGuest) { setAlready({ by: "", guestCancelled: true }); setStampError(""); setConfirmMin(false); }
    };
    const repaint = () => void keptMarks(id).then(paint);
    window.addEventListener(KEPT_CHANGED, repaint);
    void keptMarks(id).then((marks) => {
      paint(marks);
      const { state, byGuest } = marks;
      if (!current || !state) return;
      setAnsweredAt(Date.now()); setKeptStamped(state === "stamped"); setKeptDone(state === "done"); setKeptIgnored(state === "ignored");
      setStaffCancelled(state === "cancelled" && !byGuest);
    });
    return () => { current = false; window.removeEventListener(KEPT_CHANGED, repaint); };
  }, [location.hash]);
  const lateUrl = pageUrl ?? location.pathname;
  const minutesOf = useLateMinutes([lateUrl]);
  const lateOrder = order && !order.cancelled ? { at: order.receivedAt, answeredAt, url: lateUrl } : null;
  useLateTick(lateOrder ? [lateOrder] : [], minutesOf);
  const stampKey = useRef(newStampKey());
  const [stamping, setStamping] = useState(false);
  const [stamped, setStamped] = useState<Stamped | null>(null);
  const [stampError, setStampError] = useState("");
  // Stamp can still help after a refusal (order-stamp.ts canStampAgain); undone: staff took the stamp back and can type another number.
  const [again, setAgain] = useState(false);
  const [undone, setUndone] = useState(false);
  // Group guests stamped so far (null: staff can still count them).
  const [groupDone, setGroupDone] = useState<number | null>(null);
  const [confirmMin, setConfirmMin] = useState(false);
  // The number staff type for a table order; after its stamp it is the number the WhatsApp button opens.
  const [guestPhone, setGuestPhone] = useState("");
  // A group order: how many of the other guests' cards staff approve (none until they count who is at the table).
  const [group, setGroup] = useState(0);
  useEffect(() => {
    setStamped(null); setStampError(""); setGuestPhone(""); setGroup(0); setAgain(false); setUndone(false); setGroupDone(null); setConfirmMin(false);
    const id = readPagerOrder(location.hash)?.id;
    stampKey.current = id ? orderStampKey(id) : newStampKey();
  }, [location.hash]);
  // What the Worker says has become of the order, asked on each opening (a second tap on its notification asks again). Nothing waits
  // for it: an answer that comes after staff pressed a button here is dropped.
  const [now, setNow] = useState<OrderNow | null>(null);
  const acted = useRef(false);
  useEffect(() => { setNow(null); }, [location.hash]);
  useEffect(() => {
    const id = readPagerOrder(location.hash)?.id;
    if (!id || !made?.check) return;
    let current = true;
    acted.current = false;
    void made.check(id).then((answer) => {
      if (!current || acted.current || !answer) return;
      setNow(answer);
      if (answer.state === "waiting") return;
      setAnsweredAt(Date.now()); markAnswered(id);
      if (answer.state === "cancelled") { setStampError(""); setConfirmMin(false); setAgain(false); }
      // this phone's history learns it too, as from a cancel push or the late-order read
      if (answer.state === "ignored") markKeptOrder(id, "ignored");
      else if (answer.cancelledBy === "staff") markKeptOrder(id, "cancelled");
      else if (answer.cancelledBy || answer.ready || answer.received) void import("../order-history/store").then((history) => history.markKeptFromWorker({
        ...(answer.cancelledBy ? { cancelled: [id] } : {}), ...(answer.ready ? { ready: [id] } : {}), ...(answer.received ? { received: [id] } : {}) })).catch(() => undefined);
    }, () => undefined);
    return () => { current = false; };
  }, [location.hash, location.key]);
  // Opened from counter mode's list or order history further down the page: bring the card into view.
  const card = useRef<HTMLElement>(null);
  useEffect(() => { if (order) card.current?.scrollIntoView?.({ block: "start" }); }, [order]);
  if (!order) return null;
  const ar = locale === "ar";
  const close = () => { setOrder(null); navigate(`${location.pathname}${location.search}`, { replace: true }); };
  // Done frees the table's place under the 3-waiting limit; Ignore marks it fake, tells the guest's page it was not accepted, and flags that phone's next orders.
  const mark = async (action: "done" | "ignore") => {
    if (!order.id || !onMark || busy) return;
    acted.current = true;
    setBusy(true); setFailed(false);
    // Confirm stamps too when there is a number to stamp: the order's own, or the one staff typed.
    const ask = action === "done" && onStamp && (order.stamp || (order.stampByPhone && typed)) ? guestOf(false) : undefined;
    const answer = await onMark(order.id, action, ask).catch(() => false as const);
    setBusy(false);
    if (answer === false) { setFailed(true); return; }
    // another phone's answer: a cancel stays a cancel on this phone too, never "Done"
    markKeptOrder(order.id, answer.already?.guestCancelled ? "guest-cancelled" : answer.already?.staffCancelled ? "cancelled"
      : action === "ignore" ? "ignored" : answer.stamp?.ok ? "stamped" : "done");
    markAnswered(order.id);
    setAnsweredAt(Date.now());
    // First tap wins: a later phone is told who confirmed it instead of closing silently.
    if (answer.already) setAlready(answer.already);
    if (answer.stamp) { setConfirmed(true); showStamp(answer.stamp); }
    if (!answer.already && !answer.stamp) close();
  };
  const typed = latinDigits(guestPhone).replace(/[^\d+]/g, "");
  const typing = order.stampByPhone || undone;
  const guestOf = (meetsMinimum: boolean): StampGuest => ({ ...(typing ? { phone: typed, ...(order.name ? { firstName: order.name } : {}) } : {}), ...(group > 0 ? { group } : {}),
    ...(meetsMinimum ? { meetsMinimum: true } : {}) });
  const showStamp = (answer: StampOutcome) => {
    if (answer.ok) { setStamped(answer); setUndone(false); setStampError(""); setGroupDone(group > 0 ? group : null); return; }
    setAgain(canStampAgain(answer.error) && answer.error !== "minimum_confirm_required");
    if (answer.error === "minimum_confirm_required") setConfirmMin(true);
    setStampError(stampProblem(answer.error, ar, answer.nextStampAt));
  };
  // meetsMinimum: staff confirmed the bill reached the owner's minimum, after the Worker said this order has no total on file
  const stamp = async (meetsMinimum = false) => {
    if (!order.id || !onStamp || stamping) return;
    if (typing && !/^\+?\d{7,15}$/.test(typed)) { setStampError(stampProblem("invalid_phone", ar)); return; }
    acted.current = true;
    setStamping(true); setStampError(""); setConfirmMin(false);
    const answer = await onStamp(order.id, stampKey.current, guestOf(meetsMinimum)).catch(() => ({ ok: false as const, error: "offline" }));
    setStamping(false);
    // A dropped connection keeps the key, so a second tap still gives one stamp.
    if (answer.ok || !["offline", "stamp_failed"].includes(answer.error)) stampKey.current = newStampKey();
    if (answer.ok) { showStamp(answer); markKeptOrder(order.id, "stamped"); markAnswered(order.id); setAnsweredAt(Date.now()); return; }
    // The guest cancelled it: the card says so and offers no stamp, as after Confirm (Dec 13)
    if (answer.error === "order_cancelled") { setAlready({ by: "", guestCancelled: true }); return; }
    showStamp(answer);
  };
  // Undo takes back everything this order stamped; the order stays confirmed, and staff can stamp another number.
  const undo = async () => {
    if (!order.id || !onStep || !stamped?.eventId || stamping) return;
    setStamping(true); setStampError("");
    const answer = await onStep(order.id, "undo-stamp", { eventId: stamped.eventId }).catch(() => ({ ok: false as const, error: "offline" }));
    setStamping(false);
    if (!answer.ok) { setStampError(stampProblem(answer.error, ar)); return; }
    stampKey.current = newStampKey();
    acted.current = true;
    setStamped(null); setUndone(true); setConfirmed(true); setKeptStamped(false); setGroup(0); setGroupDone(null); setGuestPhone(typed || order.phone || "");
    markKeptOrder(order.id, "done");
  };
  const stampGroup = async () => {
    if (!order.id || !onStep || group === 0 || stamping) return;
    setStamping(true); setStampError("");
    const answer = await onStep(order.id, "stamp-group", { group }).catch(() => ({ ok: false as const, error: "offline" }));
    setStamping(false);
    if (answer.ok) setGroupDone(answer.groupStamped ?? group); else setStampError(stampProblem(answer.error, ar));
  };
  const canStamp = Boolean(onStamp && (order.stamp || order.stampByPhone));
  // A guest-cancelled order offers no stamp (owner, Dec 13: staff tried to stamp one)
  const { cancelled, isConfirmed, stampedBefore, status, main, ignore, offerStamp } = orderSteps({ ar, already, now, canStamp, ownNumber: Boolean(order.stamp),
    kept: { done: keptDone, stamped: keptStamped, ignored: keptIgnored, staffCancelled, made: Boolean(readyAt || gotAt) },
    here: { confirmed, stamped: Boolean(stamped), undone, stampError: Boolean(stampError), cancelled: cancelledHere } });
  const chat = order.phone ? whatsappLink(order.phone) : null;
  const call = order.phone ? callLink(order.phone) : null;
  // the number the stamp went to: the one staff typed, else the order's own
  const sharePhone = typed || order.phone || "";
  const time = new Date(order.receivedAt).toLocaleTimeString(ar ? "ar-EG" : "en-GB", { hour: "2-digit", minute: "2-digit" });
  return (
    <section ref={card} aria-labelledby="pager-order-title" className="mb-5 grid scroll-mt-20 gap-3 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="grid gap-0.5">
          <h2 id="pager-order-title" className="flex flex-wrap items-center gap-2 text-base font-semibold">
            {orderHeading(order, locale)}
            {lateOrder && isLate(lateOrder, minutesOf(lateUrl)) && <LateBadge locale={locale} />}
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
      {order.flagged && <p role="note" className="rounded-md bg-amber-100 p-2 text-sm text-amber-950">{ar ? "تحقق قبل التحضير: هذا الهاتف تجاهل الموظفون طلبًا منه أو تجاوز حد الطلبات اليوم." : "Check before you make it: staff ignored an order from this phone, or it kept hitting the order limit, today."}</p>}
      {order.repeat && (
        <p role="note" className="rounded-md bg-amber-100 p-2 text-sm text-amber-950">
          {ar
            ? `قد يكون طلبًا مكررًا: نفس الأصناف وصلت ${order.mode ? "من نفس الرقم" : "من هذه الطاولة"} خلال آخر 10 دقائق. تأكد قبل التحضير.`
            : `Possible repeat: the same items came ${order.mode ? "from this number" : "from this table"} in the last 10 minutes. Check before making it.`}
        </p>
      )}
      {status && <p role="status" className="rounded-md bg-muted p-2 text-sm">{status}</p>}
      {stampedBefore && !stamped && !cancelled && main !== "show-stamp" && !confirmed && <p className="text-sm">{ar ? "تم ختم بطاقة الولاء لهذا الطلب بالفعل." : "The loyalty stamp for this order was already given."}</p>}
      {canStamp && !cancelled && order.groupStamps && groupDone === null && (!stamped || onStep) && (stamped || !stampedBefore || order.stamp) ? (
        // Each other guest's card is stamped only when staff count them here; the rest of the group gets nothing.
        <div className="grid gap-1.5 rounded-md border border-amber-300 p-3">
          <p className="text-sm font-medium">{ar ? `طلب جماعي: ${order.groupStamps} من العملاء الآخرين أضافوا أرقامهم.`
            : `Group order: ${order.groupStamps} other ${order.groupStamps === 1 ? "guest" : "guests"} added a number.`}</p>
          <p className="text-xs text-muted-foreground">{ar ? "اختم فقط للعملاء الموجودين على الطاولة، قبل التأكيد أو بعده. العدد يبدأ من صفر."
            : "Stamp only the guests you can see at the table, before you confirm or after. It starts at zero."}</p>
          <div className="flex items-center gap-3">
            <Button type="button" size="sm" variant="outline" aria-label={ar ? "أقل" : "Fewer"} disabled={group === 0} onClick={() => setGroup(group - 1)}>−</Button>
            <span className="min-w-28 text-center text-sm tabular-nums" aria-live="polite">{ar ? arCount(group, ["بطاقة إضافية واحدة", "بطاقتان إضافيتان", "بطاقات إضافية", "بطاقة إضافية"]) : `${group} more ${group === 1 ? "card" : "cards"}`}</span>
            <Button type="button" size="sm" variant="outline" aria-label={ar ? "أكثر" : "More"} disabled={group >= order.groupStamps} onClick={() => setGroup(group + 1)}>+</Button>
          </div>
          {stamped && <Button type="button" size="sm" variant="secondary" className="justify-self-start" disabled={stamping || group === 0} onClick={() => void stampGroup()}>
            {ar ? "ختم هذه البطاقات" : "Stamp these cards"}</Button>}
        </div>
      ) : null}
      {canStamp && !cancelled && !stamped && !stampedBefore && typing && (
        <form className="grid gap-1.5 rounded-md border p-3" onSubmit={(event) => { event.preventDefault(); void (isConfirmed ? stamp() : mark("done")); }}>
          <label htmlFor="stamp-guest-phone" className="text-sm font-medium">{ar ? "بطاقة الولاء: رقم واتساب العميل" : "Loyalty card: guest's WhatsApp number"}</label>
          <p className="text-xs text-muted-foreground">{undone ? (ar ? "تم إلغاء الختم، والطلب ما زال مؤكدًا. اكتب الرقم الصحيح لو أردت الختم." : "The stamp was taken back and the order is still confirmed. Type the right number to stamp it.")
            : (ar ? "اسأل العميل عن رقمه على واتساب. لو كتبته قبل التأكيد، يضيف التأكيد الختم." : "Ask the guest for their WhatsApp number. Type it before you confirm, and Confirm adds the stamp.")}</p>
          <input id="stamp-guest-phone" type="tel" inputMode="tel" autoComplete="off" dir="ltr" maxLength={20} value={guestPhone}
            onChange={(event) => setGuestPhone(event.target.value)} placeholder="01xxxxxxxxx"
            className="h-11 rounded-md border bg-background px-3 text-base tabular-nums" />
          {isConfirmed && <Button type="submit" size="sm" variant="secondary" className="justify-self-start" disabled={stamping || !typed}>{ar ? "ختم بطاقة الولاء" : "Stamp loyalty card"}</Button>}
        </form>
      )}
      {order.id && onMark && main && (
        <div className="grid gap-1.5">
          {canStamp && (order.stamp || typed) && !stampedBefore && <p className="text-xs text-muted-foreground">{ar ? "التأكيد يضيف ختم الولاء لهذا الرقم أيضًا." : "Confirm also adds this number's loyalty stamp."}</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" disabled={busy} onClick={() => void mark("done")}>{main === "show-stamp" ? (ar ? "عرض الختم" : "Show the stamp") : (ar ? "تأكيد الطلب" : "Confirm order")}</Button>
            {ignore && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void mark("ignore")}>{ar ? "تجاهل (طلب وهمي)" : "Ignore (fake order)"}</Button>}
          </div>
        </div>
      )}
      {confirmed && !already && !stamped && !undone && !cancelled && <p role="status" className="rounded-md bg-muted p-2 text-sm">{ar ? "تم تأكيد الطلب، بدون ختم." : "The order is confirmed, with no stamp."}</p>}
      {stamped && !cancelled && (
        <div className="grid gap-2 rounded-md border p-3" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium">{stampedText(stamped.card, ar)}{groupDone ? (ar ? ` · ${arCount(groupDone, ["بطاقة واحدة", "بطاقتان", "بطاقات", "بطاقة"])} من المجموعة` : ` · ${groupDone} group ${groupDone === 1 ? "card" : "cards"}`) : ""}</p>
            {onStep && stamped.eventId && <Button type="button" size="sm" variant="outline" disabled={stamping} onClick={() => void undo()}>{ar ? "إلغاء الختم" : "Undo stamp"}</Button>}
          </div>
          <p className="text-xs text-muted-foreground">{ar ? "تم تأكيد الطلب." : "The order is confirmed."}</p>
          {sharePhone && <ShareCard ar={ar} phone={sharePhone} card={{ ...stamped.card, firstName: stamped.card.firstName ?? (order.name || null) }}
            reward={stamped.reward} place={stamped.place} link={stamped.link} freeLink={stamped.freeLink} />}
        </div>
      )}
      {(again || offerStamp) && !stamped && !typing && !cancelled && (
        <Button type="button" size="sm" variant="secondary" className="justify-self-start" disabled={stamping} onClick={() => void stamp()}>{ar ? "ختم بطاقة الولاء" : "Stamp loyalty card"}</Button>
      )}
      {stampError && <p role="alert" className="text-sm text-destructive">{stampError}</p>}
      {confirmMin && !stamped && (
        <Button type="button" size="sm" variant="secondary" className="justify-self-start" disabled={stamping} onClick={() => void stamp(true)}>
          {ar ? "الفاتورة وصلت للحد الأدنى، اختم" : "The bill reached the minimum, stamp"}</Button>)}
      {order.id && made && isConfirmed && Date.now() - order.receivedAt < MADE_FOR_MS && (
        <div className="grid gap-2 border-t pt-3">
          <ReadyStep key={order.id} ar={ar} order={order} ready={made.ready} readyAt={readyAt ?? (now?.ready ? 1 : undefined)} gotAt={gotAt ?? (now?.received ? 1 : undefined)} />
        </div>
      )}
      {order.id && made && (isConfirmed || cancelledHere) && Date.now() - order.receivedAt < MADE_FOR_MS && (
        <CancelStep ar={ar} order={order} cancel={made.cancel} onCancelled={() => { acted.current = true; setStaffCancelled(true); setCancelledHere(true); setStamped(null); setStampError(""); setConfirmMin(false); setAgain(false); }} />
      )}
      {failed && <p role="alert" className="text-sm text-destructive">{ar ? "لم يُحفظ. حاول مرة أخرى." : "Not saved. Try again."}</p>}
    </section>
  );
}
