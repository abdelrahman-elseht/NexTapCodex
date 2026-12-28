// Keeps the list of booked orders (store.ts) fresh for one screen, and rings when it is time to start on one: at its start, and again
// as often as the Worker reminds, until someone presses "Start making" on any phone.
import { useEffect, useRef, useState } from "react";
import { getCounterState, soundForUnrung } from "../counter-ring/store";
import { bookedNow, connectBooked, openedBooked, refreshBooked, stepBooked, toStart, useBooked, type BookedRow, type BookedStep, type LaterCalls } from "./store";

/** What the live connection says: the list as it opens (null: none), then each change; `remind`: it is time to start. */
export type LaterMessage = { booked: unknown } | { step: BookedStep; remind: boolean };

/** The message of the service worker for a "Time to start" push (public/pager-sw.js): this app rings, so the phone does not too. */
const START_MESSAGE = "nextap-start-order";
/** One reminder's ring. */
const RING_MS = 12_000;

export function useLater(calls: LaterCalls | null, { rings }: { rings: boolean }): { due: BookedRow[]; now: number; heard: (message: LaterMessage) => void; quiet: () => void } {
  const { rows } = useBooked();
  const [now, setNow] = useState(() => Date.now());
  const stop = useRef(0);
  const quiet = () => { if (!stop.current) return; window.clearTimeout(stop.current); stop.current = 0; soundForUnrung(false); };
  const ring = () => {
    if (!rings) return;
    quiet();
    soundForUnrung(true);
    stop.current = window.setTimeout(quiet, RING_MS);
  };
  const ringing = useRef(ring);
  ringing.current = ring;

  useEffect(() => {
    if (!calls) return;
    const disconnect = connectBooked(calls);
    // shown again: the live connection opens again and brings the list
    const shown = () => { if (document.visibilityState === "visible") setNow(Date.now()); };
    const told = (event: MessageEvent) => {
      if ((event.data as { type?: unknown } | null)?.type !== START_MESSAGE) return;
      const { wanted, armed } = getCounterState(), here = rings && wanted && armed && document.visibilityState === "visible";
      event.ports[0]?.postMessage(here ? "ringing" : "off");
      // a push for an order this app does not list: its connection is down, so the list is read
      const id = (event.data as { id?: unknown }).id;
      if (!bookedNow().rows.some((row) => row.id === id)) void refreshBooked();
      if (here) ringing.current();
    };
    document.addEventListener("visibilitychange", shown);
    navigator.serviceWorker?.addEventListener("message", told);
    return () => { disconnect(); quiet(); document.removeEventListener("visibilitychange", shown); navigator.serviceWorker?.removeEventListener("message", told); };
  }, [calls, rings]);

  // the times shown, and the next start: a minute at most, so a phone that slept is right again soon
  const open = rows.some((row) => !row.startedAt && !row.readyAt);
  useEffect(() => {
    if (!open) return;
    const next = Math.min(60_000, ...rows.filter((row) => !row.startedAt && !row.readyAt && row.start > Date.now()).map((row) => row.start - Date.now() + 50));
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(200, next));
    return () => window.clearTimeout(timer);
  }, [open, rows, now]);

  const due = toStart(rows, Math.max(now, Date.now()));
  // one that just came due rings, once; the reminders after it are the Worker's
  const seen = useRef(new Set<string>());
  const key = due.map((row) => row.id).join();
  useEffect(() => {
    const fresh = due.some((row) => !seen.current.has(row.id!));
    due.forEach((row) => seen.current.add(row.id!));
    if (!due.length) quiet(); else if (fresh) ringing.current();
  }, [key]);

  return { due, now, quiet, heard: (message) => { if ("booked" in message) openedBooked(message.booked); else { stepBooked(message.step); if (message.remind) ringing.current(); } } };
}
