// Keeps this app's list of orders that rang no phone in step with the Worker, over the live connection (live.ts): each order
// whose content arrives is saved on this phone (keep.ts). Only the cashier's app answers, "saved", once it is: the Worker
// then lets the content go. A new order that comes over it ahead of its push is saved the same way and rung at once
// (counter-ring/store.ts), and is never one that rang no phone. A customer's "I got it" heard here is marked on the kept order
// (order-history/store.ts), so an open list moves it at once. Used by cashier.tsx and owner.tsx.
import { useCallback, useEffect, useRef, useState } from "react";
import { dropAnswered, readOrderMessage, receiveOrder } from "../counter-ring/store";
import type { LaterMessage } from "../later/use-later";
import { giftsReconnected, setOrderGift } from "../order-gift/store";
import { KEPT_CHANGED } from "../order-history/changed";
import { cleanPagerOrder } from "../screens/pager-order";
import { keepHeldOrder, keepLiveOrder } from "./keep";
import { createLine } from "./line";
import { askAccess, connectLive, socketUrl, type Live } from "./live";
import { hello, NOTHING, put, readStaffMessage, remove, type Unrung } from "./state";

export function useUnrung({ path, role, active, onStale, onGone, onLater }: {
  /** The route and its query, read at each connect. */ path: () => string;
  role: "cashier" | "owner";
  /** Signed in, on a plan and page that takes orders. */ active: boolean;
  /** The fences in the address are old: they are read again. */ onStale?: () => void;
  /** Orders answered elsewhere (`cancelled`: by the customer). */ onGone?: (ids: string[], cancelled: boolean) => void;
  /** The page's booked orders (../later/use-later.ts). */ onLater?: (message: LaterMessage) => void;
}): { unrung: Unrung } {
  const [unrung, setUnrung] = useState<Unrung>(NOTHING);
  const current = useRef(unrung);
  const live = useRef<Live | null>(null);
  const calls = useRef({ path, onStale, onGone, onLater });
  calls.current = { path, onStale, onGone, onLater };
  const change = useCallback((next: (state: Unrung) => Unrung) => { current.current = next(current.current); setUnrung(current.current); }, []);

  useEffect(() => {
    if (!active) return;
    let stopped = false, greeted = false;
    const onMessage = (data: unknown) => {
      const message = readStaffMessage(data);
      if (!message) return;
      const now = Date.now();
      if (message.type === "later") { calls.current.onLater?.(message); return; }
      if (message.type === "booked") { calls.current.onLater?.({ booked: message.list }); return; }
      if (message.type === "hello") {
        if (!message.later) calls.current.onLater?.({ booked: null });
        // a connection after the first: what changed in the break was not heard
        if (greeted) giftsReconnected();
        greeted = true;
        const next = hello(current.current, message, now);
        change(() => next.state);
        if (next.gone.length) calls.current.onGone?.(next.gone, false);
      } else if (message.type === "answered") {
        change((state) => remove(state, message.id));
        if (!message.cancelled) dropAnswered([message.id]);
        calls.current.onGone?.([message.id], message.cancelled);
      } else if (message.type === "gift") {
        setOrderGift(message.id, message);
      } else if (message.type === "picked") {
        void import("../order-history/store").then((history) => history.markKeptFromWorker({ received: [message.id], receivedAges: { [message.id]: message.age } })).catch(() => undefined);
      } else if (message.type === "ring") {
        void keepLiveOrder(message.order).then((kept) => {
          if (stopped || !kept) return;
          const order = readOrderMessage(kept.ring, window.location.origin);
          // listed first, then the lists read it from the phone's history; off screen the push's notification rings instead
          if (order && document.visibilityState === "visible") void receiveOrder(order, () => undefined);
          window.dispatchEvent(new Event(KEPT_CHANGED));
        });
      } else {
        const id = message.id;
        const known = current.current.waiting.find((one) => one.id === id);
        change((state) => put(state, id, now - message.age, known?.order ? {} : { pending: true, failed: false }));
        void keepHeldOrder(message.order).then((kept) => {
          if (stopped || !current.current.waiting.some((one) => one.id === id)) return;
          if (!kept) { change((state) => put(state, id, now, { pending: false, failed: true })); return; }
          change((state) => put(state, id, now, { pending: false, failed: false, order: cleanPagerOrder(kept.order) }));
          if (role === "cashier") live.current?.send(`saved ${id}`);
          window.dispatchEvent(new Event(KEPT_CHANGED));
        });
      }
    };
    const mayConnect = async () => {
      const may = await askAccess(calls.current.path());
      if (may !== "stale") return may;
      calls.current.onStale?.();
      return undefined;
    };
    // the page's own address, up to "counter/" or "pager/"
    const line = createLine(calls.current.path().replace(/(?:counter|pager)\/live(?:\?.*)?$/, ""), (message) => live.current?.send(message) ?? false);
    live.current = connectLive({ url: () => socketUrl(calls.current.path()), onMessage, mayConnect, line });
    return () => { stopped = true; live.current?.close(); live.current = null; change(() => NOTHING); };
  }, [active, role, change]);

  return { unrung };
}
