// What one opened order knows and can do, apart from how it is drawn: the marks this phone kept, the Worker's word as it
// opens, the typed loyalty number, the group count, and the stamp steps after Confirm (stamp, undo, group cards). Used by the
// owner's order page (order-page.tsx) and the cashier's open order (counter/orders/); the parts they share are drawn by
// order-card-parts.tsx, and which steps are left is order-steps.ts.
import { useEffect, useRef, useState } from "react";
import { latinDigits } from "./guest-card-share";
import { canStampAgain, orderStampKey, type GiftReply, type MarkAlready, type Stamped, type StampOutcome } from "./order-stamp";
import type { MadeCalls, OrderNow } from "./order-made";
import { orderSteps } from "./order-steps";
import { markAnswered, markKeptOrder, recordCheck } from "./order-record";
import type { OrderStampStep, PagerOrder, StampGuest, StampPagerOrder } from "./pager-order";
import { useLateMinutes, useLateTick } from "../counter-ring/late";
import { KEPT_CHANGED } from "../order-history/changed";
import type { KeptMarks } from "../order-history/store";

const newStampKey = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9_-]/g, "");

/** Orders this phone already marked Done, Ignored, Stamped or Cancelled (order history keeps the mark) are answered even when the card is opened later. */
const keptMarks = (id: string) => import("../order-history/store").then((history) => history.keptOrderMarks(id)).catch((): KeptMarks => ({}));

/** The words come from order-stamp.ts stampProblem, in the screen's language. */
export type StampError = { code: string; at?: string | null | undefined };
/** What a screen may keep of the stamp steps, to show them again after it was closed (the cashier's Making tab). */
export type StampFields = { confirmed: boolean; stamped: Stamped | null; stampError: StampError | null; again: boolean; undone: boolean;
  confirmMin: boolean; groupDone: number | null; guestPhone: string; group: number; stampKey: string; gift?: GiftReply | null };

/** What a stamp answer leaves on the order; `group`: the other guests' cards asked with it, of which the Worker says how many were stamped. */
export function stampFields(answer: StampOutcome, group: number): Partial<StampFields> {
  if (answer.ok) return { stamped: answer, undone: false, stampError: null, groupDone: group > 0 ? answer.groupStamped ?? group : null };
  return { again: canStampAgain(answer.error) && answer.error !== "minimum_confirm_required", stampError: { code: answer.error, at: answer.nextStampAt },
    ...(answer.error === "minimum_confirm_required" ? { confirmMin: true } : {}), ...(answer.groupStamped ? { groupDone: answer.groupStamped } : {}) };
}

const byGuestCancel = (cancelled: boolean | undefined): MarkAlready | null => cancelled ? { by: "", guestCancelled: true } : null;

export function useOrderCard({ ar, order, opened, resetKey, checkKey, onStamp, onStep, made, lateUrl, restore }: {
  ar: boolean;
  /** The order on screen (null once the card closed). */ order: PagerOrder | null;
  /** The order the screen was opened for, and keys that change when another is opened, or the same one again. */
  opened: PagerOrder | null; resetKey: string; checkKey: string;
  onStamp?: StampPagerOrder | undefined; onStep?: OrderStampStep | undefined; made?: MadeCalls | undefined;
  /** Any address under the order's `/owner/businesses/<id>/pages/<id>`, for that business's late-order minutes. */ lateUrl: string;
  restore?: Partial<StampFields> | undefined;
}) {
  const id = opened?.id;
  const [already, setAlready] = useState<MarkAlready | null>(() => byGuestCancel(opened?.cancelled));
  // The order was confirmed here with a stamp asked: the card stays, to show the stamp and its Undo or why there is none.
  const [confirmed, setConfirmed] = useState(restore?.confirmed ?? false);
  // This phone stamped the order before (order history opens it again): Confirm would only show that stamp.
  const [keptStamped, setKeptStamped] = useState(false);
  // This phone confirmed it before, or staff cancelled it after a confirm; readyAt: this phone marked it ready.
  const [keptDone, setKeptDone] = useState(false);
  // Confirmed with this screen's own button, when no stamp was asked (the order's page stays open).
  const [sentDone, setSentDone] = useState(false);
  const [doneAt, setDoneAt] = useState<number | undefined>(undefined);
  const [keptIgnored, setKeptIgnored] = useState(false);
  const [staffCancelled, setStaffCancelled] = useState(false);
  // Cancelled with this card's own button: CancelStep then says what became of the stamp.
  const [cancelledHere, setCancelledHere] = useState(false);
  const [readyAt, setReadyAt] = useState<number | undefined>(undefined);
  const [gotAt, setGotAt] = useState<number | undefined>(undefined);
  // Late: the order is unanswered (not marked on this phone, not just answered here) and waited past the owner's minutes.
  const [answeredAt, setAnsweredAt] = useState<number | undefined>(undefined);
  const stampKey = useRef(restore?.stampKey ?? (id ? orderStampKey(id) : newStampKey()));
  const [stamping, setStamping] = useState(false);
  const [stamped, setStamped] = useState<Stamped | null>(restore?.stamped ?? null);
  const [stampError, setStampError] = useState<StampError | null>(restore?.stampError ?? null);
  // Stamp can still help after a refusal (order-stamp.ts canStampAgain); undone: staff took the stamp back and can type another number.
  const [again, setAgain] = useState(restore?.again ?? false);
  const [undone, setUndone] = useState(restore?.undone ?? false);
  // Group guests stamped so far (null: staff can still count them).
  const [groupDone, setGroupDone] = useState<number | null>(restore?.groupDone ?? null);
  const [confirmMin, setConfirmMin] = useState(restore?.confirmMin ?? false);
  // What became of the order's loyalty gift at Confirm: a lost one changes what staff charge.
  const [gift, setGift] = useState<GiftReply | null>(restore?.gift ?? null);
  // The number staff type for a table order; after its stamp it is the number the WhatsApp button opens.
  const [guestPhone, setGuestPhone] = useState(restore?.guestPhone ?? "");
  // A group order: how many of the other guests' cards are stamped with the order's. Everyone who added a number (owner, Dec 27:
  // one Confirm stamps them all), and staff lower it for a guest who is not at the table.
  const everyone = opened?.groupStamps ?? 0;
  const [group, setGroup] = useState(restore?.group ?? everyone);
  // What the Worker says has become of the order, asked on each opening (a second tap on its notification asks again). Nothing waits
  // for it: an answer that comes after staff pressed a button here is dropped.
  const [now, setNow] = useState<OrderNow | null>(null);
  const acted = useRef(false);

  useEffect(() => {
    setAlready(byGuestCancel(opened?.cancelled)); setConfirmed(restore?.confirmed ?? false); setAnsweredAt(undefined);
    setKeptStamped(false); setKeptDone(false); setSentDone(false); setDoneAt(undefined); setKeptIgnored(false); setStaffCancelled(false); setCancelledHere(false); setReadyAt(undefined); setGotAt(undefined);
    setStamped(restore?.stamped ?? null); setStampError(restore?.stampError ?? null); setGuestPhone(restore?.guestPhone ?? ""); setGroup(restore?.group ?? everyone);
    setAgain(restore?.again ?? false); setUndone(restore?.undone ?? false); setGroupDone(restore?.groupDone ?? null); setConfirmMin(restore?.confirmMin ?? false); setGift(restore?.gift ?? null);
    stampKey.current = restore?.stampKey ?? (id ? orderStampKey(id) : newStampKey());
    if (!id) return;
    let current = true;
    // What can also happen elsewhere: the guest's cancel, ready, received. It is painted on opening and on each new mark.
    const paint = ({ byGuest, doneAt: done, readyAt: at, gotAt: got }: KeptMarks) => {
      if (!current) return;
      // an order this phone never kept has no time of its own: the one noted at Confirm stays
      setDoneAt((noted) => done ?? noted); setReadyAt(at); setGotAt(got);
      if (byGuest || at || got) setAnsweredAt(Date.now());
      if (byGuest) { setAlready({ by: "", guestCancelled: true }); setStampError(null); setConfirmMin(false); }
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
  }, [resetKey]);

  const minutesOf = useLateMinutes([lateUrl]);
  const lateOrder = order && !order.cancelled ? { at: order.receivedAt, answeredAt, url: lateUrl } : null;
  useLateTick(lateOrder ? [lateOrder] : [], minutesOf);

  useEffect(() => { setNow(null); }, [resetKey]);
  useEffect(() => {
    if (!id || !made?.check) return;
    let current = true;
    acted.current = false;
    void made.check(id).then((answer) => {
      if (!current || acted.current || !answer) return;
      setNow(answer);
      if (answer.state === "waiting") return;
      setAnsweredAt(Date.now()); markAnswered(id);
      if (answer.state === "cancelled") { setStampError(null); setConfirmMin(false); setAgain(false); }
      recordCheck(id, answer);
    }, () => undefined);
    return () => { current = false; };
  }, [resetKey, checkKey]);

  const typed = latinDigits(guestPhone).replace(/[^\d+]/g, "");
  const typing = Boolean(order?.stampByPhone || undone);
  const canStamp = Boolean(onStamp && (order?.stamp || order?.stampByPhone));
  const guestOf = (meetsMinimum: boolean): StampGuest => ({ ...(typing ? { phone: typed, ...(order?.name ? { firstName: order.name } : {}) } : {}), ...(group > 0 ? { group } : {}),
    ...(meetsMinimum ? { meetsMinimum: true } : {}) });
  /** What Confirm sends about the guest: it stamps too when there is a number, the order's own or the one staff typed. */
  const askStamp = (): StampGuest | undefined => onStamp && (order?.stamp || (order?.stampByPhone && typed)) ? guestOf(false) : undefined;
  const showStamp = (answer: StampOutcome) => {
    // shown again after an earlier Confirm that stamped no group guest: they can still be counted
    const next = stampFields(answer, steps.stampedBefore && answer.ok && answer.groupStamped === 0 ? 0 : group);
    if (next.stamped !== undefined) setStamped(next.stamped);
    if (next.undone !== undefined) setUndone(next.undone);
    if (next.stampError !== undefined) setStampError(next.stampError);
    if (next.groupDone !== undefined) setGroupDone(next.groupDone);
    if (next.again !== undefined) setAgain(next.again);
    if (next.confirmMin !== undefined) setConfirmMin(next.confirmMin);
  };
  // meetsMinimum: staff confirmed the bill reached the owner's minimum, after the Worker said this order has no total on file
  const stamp = async (meetsMinimum = false) => {
    if (!order?.id || !onStamp || stamping) return;
    if (typing && !/^\+?\d{7,15}$/.test(typed)) { setStampError({ code: "invalid_phone" }); return; }
    acted.current = true;
    setStamping(true); setStampError(null); setConfirmMin(false);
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
    if (!order?.id || !onStep || !stamped?.eventId || stamping) return;
    setStamping(true); setStampError(null);
    const answer = await onStep(order.id, "undo-stamp", { eventId: stamped.eventId }).catch(() => ({ ok: false as const, error: "offline" }));
    setStamping(false);
    if (!answer.ok) { setStampError({ code: answer.error }); return; }
    stampKey.current = newStampKey();
    acted.current = true;
    setStamped(null); setUndone(true); setConfirmed(true); setKeptStamped(false); setGroupDone(null); setGuestPhone(typed || order.phone || "");
    markKeptOrder(order.id, "done");
  };
  const stampGroup = async () => {
    if (!order?.id || !onStep || group === 0 || stamping) return;
    setStamping(true); setStampError(null);
    const answer = await onStep(order.id, "stamp-group", { group }).catch(() => ({ ok: false as const, error: "offline" }));
    setStamping(false);
    if (answer.ok) setGroupDone(answer.groupStamped ?? group); else setStampError({ code: answer.error });
  };
  // A guest-cancelled order offers no stamp (owner, Dec 13: staff tried to stamp one)
  const steps = orderSteps({ ar, already, now, canStamp, ownNumber: Boolean(order?.stamp),
    kept: { done: keptDone, stamped: keptStamped, ignored: keptIgnored, staffCancelled, made: Boolean(readyAt || gotAt) },
    here: { confirmed: confirmed || sentDone, stamped: Boolean(stamped), undone, stampError: Boolean(stampError), cancelled: cancelledHere } });

  return {
    ...steps, ar, order, already, confirmed, stamped, stampError, again, undone, groupDone, confirmMin, guestPhone, setGuestPhone, group, setGroup,
    gift, stamping, stamp, undo, stampGroup, hasSteps: Boolean(onStep), typed, typing, canStamp, guestOf, askStamp, now, doneAt, readyAt, gotAt, cancelledHere, lateOrder, lateMinutes: minutesOf(lateUrl),
    /** A button on this card is at work: a late answer of the opening check is dropped. */
    touch: () => { acted.current = true; },
    /** Confirm or Ignore went through: first tap wins, so a later phone is told who confirmed it. `confirm`: it was Confirm. */
    noteAnswer(answer: { already?: MarkAlready | undefined; stamp?: StampOutcome | undefined; gift?: GiftReply | undefined }, confirm = false) {
      setAnsweredAt(Date.now());
      if (confirm && !answer.already) { setSentDone(true); setDoneAt(Date.now()); }
      if (answer.already) setAlready(answer.already);
      if (answer.gift) setGift(answer.gift);
      if (answer.stamp) { setConfirmed(true); showStamp(answer.stamp); }
    },
    cancelledNow() { acted.current = true; setStaffCancelled(true); setCancelledHere(true); setStamped(null); setStampError(null); setConfirmMin(false); setAgain(false); },
    fields: { confirmed, stamped, stampError, again, undone, confirmMin, groupDone, guestPhone, group, stampKey: stampKey.current, gift } satisfies StampFields,
  };
}
export type OrderCard = ReturnType<typeof useOrderCard>;
