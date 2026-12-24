// Keeps this app's list of orders that rang no phone in step with the Worker, over the live connection (live.ts): each order
// whose content arrives is saved on this phone (keep.ts). The cashier's app says "saved" once it is; the owner's app says
// "opened" when the owner looks at the order. Used by cashier.tsx and owner.tsx.
import { useCallback, useEffect, useRef, useState } from "react";
import { KEPT_CHANGED } from "../order-history/changed";
import { cleanPagerOrder } from "../screens/pager-order";
import { keepHeldOrder } from "./keep";
import { connectLive, socketUrl, type Live } from "./live";
import { hello, NOTHING, put, readStaffMessage, remove, type Unrung } from "./state";

export function useUnrung({ path, role, active, onRefused, onGone }: {
  /** The route and its query, read at each connect. */ path: () => string;
  role: "cashier" | "owner";
  /** Signed in, on a plan and page that takes orders. */ active: boolean;
  onRefused?: () => void;
  /** Orders answered elsewhere (`cancelled`: by the customer). */ onGone?: (ids: string[], cancelled: boolean) => void;
}): { unrung: Unrung; opened: (id: string) => void } {
  const [unrung, setUnrung] = useState<Unrung>(NOTHING);
  const current = useRef(unrung);
  const live = useRef<Live | null>(null);
  const calls = useRef({ path, onRefused, onGone });
  calls.current = { path, onRefused, onGone };
  const change = useCallback((next: (state: Unrung) => Unrung) => { current.current = next(current.current); setUnrung(current.current); }, []);

  useEffect(() => {
    if (!active) return;
    let stopped = false;
    const onMessage = (data: unknown) => {
      const message = readStaffMessage(data);
      if (!message) return;
      const now = Date.now();
      if (message.type === "hello") {
        const next = hello(current.current, message, now);
        change(() => next.state);
        if (next.gone.length) calls.current.onGone?.(next.gone, false);
      } else if (message.type === "answered") {
        change((state) => remove(state, message.id));
        calls.current.onGone?.([message.id], message.cancelled);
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
    live.current = connectLive({ url: () => socketUrl(calls.current.path()), onMessage, onRefused: () => calls.current.onRefused?.() });
    return () => { stopped = true; live.current?.close(); live.current = null; change(() => NOTHING); };
  }, [active, role, change]);

  const opened = useCallback((id: string) => { live.current?.send(`opened ${id}`); }, []);
  return { unrung, opened };
}
