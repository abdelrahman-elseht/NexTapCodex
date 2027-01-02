// The cashier's four lists, live: joins the ring's lists, the booked orders (../../../later/), this phone's order history, the held answers and what was done
// here (tabs.ts), and re-reads when any of them changes. An order known only from the history (the app was reopened) is
// asked about once, so one already answered on another phone does not stay in New. So is one answered here whose
// answer the history never learned (tabs.ts lostAnswer).
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useBooked } from "../../../later/store";
import { useCounterRing } from "../../../counter-ring/store";
import { askWhenWaiting, useLateMinutes, useLateTick } from "../../../counter-ring/late";
import { KEPT_CHANGED, listKeptSince, type KeptOrder } from "../../../order-history/store";
import type { PagerOrder } from "../../pager-order";
import { answers, checkUnsure } from "./answers";
import { checkCalls, followCheck } from "./requests";
import { sessionState, subscribeSession } from "./session";
import { buildTabs, collect, lostAnswer, type Entry } from "./tabs";

/** Ready and Cancel last a day; nothing older is listed. */
const LOOK_BACK_MS = 24 * 3_600_000;
const BACKGROUND_CHECKS = 30;
const asked = new Set<string>();
/** Lost answers whose check got no reply: asked again when the app is looked at or the connection is back, as no tab shows them. */
const noReply = new Set<string>();
const openedAt = Date.now();

/** Asks about this order again at the next read: the Worker says it was answered elsewhere (unrung/). */
export const recheck = (orderId: string): void => { asked.delete(orderId); };

export function useOrders({ base, pageId, linked }: { base: string; pageId: string; linked: { order: PagerOrder; at: number } | null }) {
  const ring = useCounterRing();
  const holding = useSyncExternalStore(answers.subscribe, answers.get, answers.get);
  const session = useSyncExternalStore(subscribeSession, sessionState, sessionState);
  const booked = useBooked();
  const [history, setHistory] = useState<KeptOrder[] | null>(null);
  const [now, setNow] = useState(() => Date.now());

  // Read again on each mark, as a new order rings or the service worker says it kept one that rings nothing, on return,
  // and now and then for the times shown.
  useEffect(() => {
    let current = true;
    const read = () => void listKeptSince(pageId, Date.now() - LOOK_BACK_MS).then(
      (rows) => { if (current) { setHistory(rows); setNow(Date.now()); } },
      () => { if (current) { setHistory((rows) => rows ?? []); setNow(Date.now()); } });
    const again = () => { if (!noReply.size) return; noReply.forEach(recheck); noReply.clear(); read(); };
    const shown = () => { if (document.visibilityState === "visible") { again(); void askWhenWaiting(base); read(); } };
    // an order kept while nothing rings: the service worker says so (public/pager-sw.js). Only this phone's store is read.
    const kept = (event: MessageEvent) => { if ((event.data as { type?: unknown } | null)?.type === "nextap-order-kept") { checkUnsure(); read(); } };
    // as this opens and as an order rings: an answer that got no reply is asked about again (not by the timer below)
    checkUnsure();
    read();
    navigator.serviceWorker?.addEventListener("message", kept);
    window.addEventListener(KEPT_CHANGED, read);
    document.addEventListener("visibilitychange", shown);
    window.addEventListener("online", again);
    const timer = setInterval(read, 20_000);
    return () => { current = false; navigator.serviceWorker?.removeEventListener("message", kept); window.removeEventListener(KEPT_CHANGED, read); document.removeEventListener("visibilitychange", shown); window.removeEventListener("online", again); clearInterval(timer); };
  }, [base, pageId, ring.orders]);
  useEffect(() => { void askWhenWaiting(base); }, [base]);

  const entries = useMemo(() => collect({
    ring: ring.orders, handled: ring.handled, history: history ?? [], records: [...session.records.values()], linked, booked,
    held: [...(holding.held ? [{ ...holding.held, hold: "held" as const }] : []), ...holding.sending.map((item) => ({ ...item, hold: "sending" as const })),
      ...holding.failed.map((item) => ({ ...item, hold: "failed" as const }))].map(({ id, action, hold, payload, ...rest }) => ({ id, action, hold, order: payload.order,
        ...("problem" in rest ? { problem: rest.problem } : {}) })),
  }), [ring.orders, ring.handled, history, session.records, holding, linked, booked]);
  const tabs = useMemo(() => buildTabs(entries, Math.max(now, Date.now())), [entries, now]);

  const minutesOf = useLateMinutes([base]);
  useLateTick(tabs.new.map((entry) => ({ at: entry.at, url: base })), minutesOf);

  // an answer that failed here but went through elsewhere is no longer a failure
  useEffect(() => {
    for (const entry of entries) if (entry.hold === "failed" && entry.marks.state) answers.drop(entry.id!);
  }, [entries]);

  useEffect(() => {
    if (!history) return;
    const lost = entries.filter((entry) => lostAnswer(entry, openedAt));
    const stale = [...lost, ...tabs.new.filter((entry: Entry) => entry.id && entry.kept && !entry.ringing && !entry.hold && !entry.marks.state && !lost.includes(entry))]
      .filter((entry) => !asked.has(entry.id!)).slice(0, BACKGROUND_CHECKS);
    if (!stale.length) return;
    stale.forEach((entry) => asked.add(entry.id!));
    const calls = checkCalls(base);
    void (async () => {
      for (const entry of stale) {
        const answer = await calls.check!(entry.id!).catch(() => null);
        if (answer) followCheck(entry, answer, Date.now(), lost.includes(entry));
        else if (lost.includes(entry)) noReply.add(entry.id!);
      }
    })();
  }, [history, entries, tabs.new, base]);

  return { ready: history !== null, entries, tabs, now: Math.max(now, Date.now()), lateMinutes: minutesOf(base), holding, session, moreLater: booked.more };
}
export type Orders = ReturnType<typeof useOrders>;
