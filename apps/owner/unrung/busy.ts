// Whether staff are in the middle of something, so the window about orders that rang no phone waits (UNRUNG_ORDERS.md): a
// field in use or filled in, a dialog or the camera open, or a tap a moment ago. The screen is read on its own events, only
// while there is something to show. Tested in tests/unit/owner-unrung.test.ts.
import { useEffect, useRef, useState } from "react";

export const TAP_QUIET_MS = 4_000;
const TAPS = ["pointerdown", "keydown"];
/** Our own window's taps and fields do not count. */
const OURS = "[data-unrung]";

const FIELDS = "input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=button]):not([type=submit]),textarea,select";

export function busyNow(doc: Document, lastTap: number, now: number): boolean {
  if (now - lastTap < TAP_QUIET_MS) return true;
  const focused = doc.activeElement;
  if (focused?.matches?.(FIELDS) && !focused.closest(OURS)) return true;
  // an answer still held for Undo (the cashier's bottom bar), or the camera
  if (doc.querySelector("[data-busy],video")) return true;
  if ([...doc.querySelectorAll('[role="dialog"],[role="alertdialog"],dialog[open]')].some((one) => !one.closest(OURS) && !one.matches(OURS))) return true;
  return [...doc.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input[type=tel],input[type=number],input[inputmode=numeric],input[inputmode=tel],textarea")]
    .some((field) => field.value !== "" && !field.closest(OURS));
}

export function useBusy(watch: boolean): boolean {
  const [busy, setBusy] = useState(true);
  const lastTap = useRef(0);
  // the last tap is noted all along, so an order that arrives mid-tap still waits
  useEffect(() => {
    const tapped = (event: Event) => { if (!(event.target as Element | null)?.closest?.(OURS)) lastTap.current = Date.now(); };
    TAPS.forEach((name) => document.addEventListener(name, tapped, true));
    return () => TAPS.forEach((name) => document.removeEventListener(name, tapped, true));
  }, []);
  useEffect(() => {
    if (!watch) { setBusy(true); return; }
    let soon = 0;
    let after = 0;
    const read = () => {
      const now = Date.now();
      setBusy(busyNow(document, lastTap.current, now));
      window.clearTimeout(after);
      // read again when the last tap is no longer "a moment ago"
      if (now - lastTap.current < TAP_QUIET_MS) after = window.setTimeout(read, TAP_QUIET_MS - (now - lastTap.current) + 50);
    };
    const later = () => { window.clearTimeout(soon); soon = window.setTimeout(read, 150); };
    const events = [...TAPS, "focusin", "focusout", "input"];
    events.forEach((name) => document.addEventListener(name, later, true));
    // a dialog or the camera opening and closing
    const watcher = new MutationObserver(later);
    watcher.observe(document.body, { childList: true, subtree: true });
    read();
    return () => {
      events.forEach((name) => document.removeEventListener(name, later, true));
      watcher.disconnect();
      window.clearTimeout(soon);
      window.clearTimeout(after);
    };
  }, [watch]);
  return busy;
}
