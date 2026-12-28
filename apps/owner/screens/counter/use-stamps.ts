// The Stamps page's state and requests: the number typed, the card found by it or by a scanned free-item code, the stamp,
// free item, undo and first name (routes/owner-counter.ts; the rules are the Worker's domain/loyalty.ts). Held by the
// cashier screen, so what was typed and the card on screen stay while the cashier looks at an order and comes back.
import { useEffect, useRef, useState } from "react";
import { freeItemAddress } from "../guest-card-share";
import type { PagerOrder } from "../pager-order";
import { counterCall, newKey, type CardView, type CounterState } from "./counter-api";
import { problem } from "./problem";

/** A card found by phone number, or by a scanned free-item code (`token`, no number: only the free item can be given). */
export type Found = { phone: string; last3: string; card: CardView | null; token?: string };

export function useStamps({ ar, base, state, order, onSignedOut }: { ar: boolean; base: string; state: CounterState | null;
  /** The order open on the Orders page: its number and name fill the form. */ order: PagerOrder | null | undefined; onSignedOut: () => void }) {
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const orderName = order?.name ?? "";
  // Same rule as the order claim (routes/pager.ts): the first word, at most 40 characters, no control characters.
  const orderFirstName = orderName.replace(/\p{Cc}/gu, " ").trim().split(/\s+/)[0]?.slice(0, 40) ?? "";
  const [phone, setPhone] = useState("");
  const [found, setFound] = useState<Found | null>(null);
  // a card with a gift ready names the one it earned; the owner may have changed it since
  const reward = found?.card?.gift?.[ar ? "ar" : "en"] ?? (ar ? state?.program.rewardAr : state?.program.rewardEn) ?? "";
  const [firstName, setFirstName] = useState("");
  const [editingName, setEditingName] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  // The owner's minimum: a stamp by number has no order total, so the cashier ticks that the bill reached it (each stamp).
  const [meetsMin, setMeetsMin] = useState(false);
  // The free-item link for the WhatsApp message, once the card (found by number) has a free item ready.
  const [freeLink, setFreeLink] = useState<string | null>(null);
  // One key per press: a retry after a dropped connection sends the same key, so the customer still gets one stamp.
  const stampKey = useRef(newKey());
  const redeemKey = useRef(newKey());
  // A delivery or pickup order brings the customer's number, so the cashier does not type it. It fills an empty box, or one
  // that still holds an earlier order's number; what the cashier typed, and an open card, stay.
  const orderPhone = order?.phone ?? "";
  const filled = useRef("");
  useEffect(() => {
    if (found || (phone && phone !== filled.current)) return;
    filled.current = orderPhone;
    setPhone(orderPhone);
  }, [orderPhone]);
  // The order's name belongs to the order's number only: the open order may not be the customer standing at the counter.
  const sameCustomer = (number: string) => Boolean(orderPhone) && number === orderPhone;

  // A line already said stays in the old language, so a language change clears it.
  useEffect(() => { setMessage(""); setDone(""); }, [ar]);

  // Keys already sent once: only those are kept for a retry. A key made when the screen opened is renewed at its first send,
  // so its time (counter-api.ts newKey) is when the press happened.
  const sentKeys = useRef(new Set<string>());
  const run = async <T,>(path: string, payload: unknown, onOk: (data: T) => void, keyRef?: { current: string }) => {
    setBusy(true); setMessage(""); setDone("");
    const keyed = payload as { idempotencyKey?: string };
    if (keyRef && keyed.idempotencyKey === keyRef.current && !sentKeys.current.has(keyRef.current)) {
      keyRef.current = newKey();
      payload = { ...keyed, idempotencyKey: keyRef.current };
    }
    if (keyRef) sentKeys.current.add(keyRef.current);
    const answer = await counterCall<T>(base + path, payload);
    setBusy(false);
    if (keyRef && (answer.ok || answer.error !== "offline")) keyRef.current = newKey();
    if (answer.ok) { onOk(answer.data); return; }
    // Signed out, or cashier mode was turned off from another phone: start again from the phone's state.
    if (answer.status === 401 || answer.error === "counter_required") { onSignedOut(); return; }
    const card = answer.body.card as CardView | undefined;
    // A stamp refused from the phone form (too soon) still opens the customer's card, with the time of the next stamp.
    if (card) setFound(found ? { ...found, card } : { phone, last3: card.last3, card });
    setMessage(problem(answer, ar, reward));
  };
  const reset = () => { setFound(null); setPhone(""); setFirstName(""); setMessage(""); setDone(""); setConfirming(false); setEditingName(false); setScanning(false); };
  const card = found?.card ?? null;
  const linkPhone = found && !found.token && card && card.rewardsReady > 0 ? found.phone : "";
  useEffect(() => {
    setFreeLink(null);
    if (!linkPhone) return;
    let current = true;
    void counterCall<{ token: string; url: string | null }>(base + "/card-link", { phone: linkPhone }).then((answer) => {
      if (current && answer.ok) setFreeLink(freeItemAddress(answer.data.url, answer.data.token));
    });
    return () => { current = false; };
  }, [base, linkPhone]);
  const waitUntil = card?.nextStampAt && Date.parse(card.nextStampAt) > Date.now() ? card.nextStampAt : null;
  // Tier 3's cashier phone confirms orders but gives no stamps: loyalty is tier 4 (owner, Dec 16). An older Worker sends no flag.
  const loyalty = state?.loyalty !== false;
  const minimumMinor = state?.program.minOrderMinor ?? 0;

  return {
    reward, phone, setPhone, found, setFound, firstName, setFirstName, editingName, setEditingName, confirming, setConfirming,
    message, setMessage, done, setDone, busy, scanning, setScanning, meetsMin, setMeetsMin, freeLink, stampKey, redeemKey, run, reset, card, waitUntil,
    loyalty, minimumMinor, needsMin: minimumMinor > 0 && !meetsMin, minPart: meetsMin ? { meetsMinimum: true } : {},
    orderName, orderFirstName, sameCustomer, tr,
    /** What the Help lesson for a stamp by number follows: only "Stamp added." counts as done. */
    report: busy ? "saving" : done === tr("Stamp added.", "تمت إضافة الختم.") ? "saved" : message ? "failed" : "idle",
  };
}
export type Stamps = ReturnType<typeof useStamps>;
