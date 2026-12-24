// Whether staff are in the middle of something, so the window about orders that rang no phone waits (UNRUNG_ORDERS.md): a
// field in use, something typed and not yet saved, a dialog or the camera open, or a tap a moment ago. A field that only
// shows a saved setting does not count. The screen is read on its own events, only while there is something to show.
// Tested in tests/unit/owner-unrung.test.ts and tests/ui/owner/unrung-window.test.tsx.
import { useEffect, useRef, useState } from "react";
import { SAVED_EVENT } from "../saved";

export const TAP_QUIET_MS = 4_000;
const TAPS = ["pointerdown", "keydown"];
/** Our own window's taps and fields do not count. */
const OURS = "[data-unrung]";

const FIELDS = "input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=button]):not([type=submit]),textarea,select";
/** Fields whose unsaved typing holds the window after they are left: numbers, phone numbers and long text. */
const HELD = "input[type=tel],input[type=number],input[inputmode=numeric],input[inputmode=tel],input[inputmode=decimal],textarea";

type Field = HTMLInputElement | HTMLTextAreaElement;
/** What each field held before this person first typed in it, since the app last saved. */
export type Typed = Map<Field, string>;

export function busyNow(doc: Document, lastTap: number, now: number, typed: Typed): boolean {
  if (now - lastTap < TAP_QUIET_MS) return true;
  const focused = doc.activeElement;
  if (focused?.matches?.(FIELDS) && !focused.closest(OURS)) return true;
  // an answer still held for Undo (the cashier's bottom bar), or the camera
  if (doc.querySelector("[data-busy],video")) return true;
  if ([...doc.querySelectorAll('[role="dialog"],[role="alertdialog"],dialog[open]')].some((one) => !one.closest(OURS) && !one.matches(OURS))) return true;
  return [...typed].some(([field, before]) => field.isConnected && field.value !== before);
}

export function useBusy(watch: boolean): boolean {
  const [busy, setBusy] = useState(true);
  const lastTap = useRef(0);
  const typed = useRef<Typed>(new Map());
  // taps and typing are noted all along, so an order that arrives mid-tap or after some typing still waits
  useEffect(() => {
    const tapped = (event: Event) => { if (!(event.target as Element | null)?.closest?.(OURS)) lastTap.current = Date.now(); };
    // before the change lands, so the field still holds what it held
    const typing = (event: Event) => {
      const field = event.target as Field | null;
      if (field?.matches?.(HELD) && !field.closest(OURS) && !typed.current.has(field)) typed.current.set(field, field.value);
    };
    const saved = () => typed.current.clear();
    TAPS.forEach((name) => document.addEventListener(name, tapped, true));
    document.addEventListener("beforeinput", typing, true);
    window.addEventListener(SAVED_EVENT, saved);
    return () => {
      TAPS.forEach((name) => document.removeEventListener(name, tapped, true));
      document.removeEventListener("beforeinput", typing, true);
      window.removeEventListener(SAVED_EVENT, saved);
    };
  }, []);
  useEffect(() => {
    if (!watch) { setBusy(true); return; }
    let soon = 0;
    let after = 0;
    const read = () => {
      const now = Date.now();
      setBusy(busyNow(document, lastTap.current, now, typed.current));
      window.clearTimeout(after);
      // read again when the last tap is no longer "a moment ago"
      if (now - lastTap.current < TAP_QUIET_MS) after = window.setTimeout(read, TAP_QUIET_MS - (now - lastTap.current) + 50);
    };
    const later = () => { window.clearTimeout(soon); soon = window.setTimeout(read, 150); };
    const events = [...TAPS, "focusin", "focusout", "input"];
    events.forEach((name) => document.addEventListener(name, later, true));
    window.addEventListener(SAVED_EVENT, later);
    // a dialog or the camera opening and closing
    const watcher = new MutationObserver(later);
    watcher.observe(document.body, { childList: true, subtree: true });
    read();
    return () => {
      events.forEach((name) => document.removeEventListener(name, later, true));
      window.removeEventListener(SAVED_EVENT, later);
      watcher.disconnect();
      window.clearTimeout(soon);
      window.clearTimeout(after);
    };
  }, [watch]);
  return busy;
}
