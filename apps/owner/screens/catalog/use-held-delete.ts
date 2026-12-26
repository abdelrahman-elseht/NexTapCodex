// Owns the delete held for Undo (docs/specs/ui-refactor/PRODUCTS_SCREEN.md, P-10): a deleted product leaves the screen at
// once and nothing is sent for 10 seconds. It is sent when they end, when another save takes it along (`take`), when a
// second product is deleted, and when the screen is left. Closing the app inside the 10 seconds sends nothing.
import { useEffect, useRef, useState } from "react";

export const UNDO_MS = 10_000;

export type HeldDelete = { id: string; name: string };

/** `send` deletes one product and never rejects; it answers false when the product is still there. */
export function useHeldDelete(send: (item: HeldDelete) => Promise<boolean>) {
  const [held, setHeld] = useState<HeldDelete | null>(null);
  const waiting = useRef<{ item: HeldDelete; timer: ReturnType<typeof setTimeout> } | null>(null);
  // Held, being sent or sent: no screen shows these and no save carries them.
  const gone = useRef(new Set<string>());
  const sending = useRef<Promise<boolean> | null>(null);
  const left = useRef(false);
  const latest = useRef(send);
  latest.current = send;

  /** Ends Undo and hands the held delete to the caller, who must get it saved. */
  function take(): HeldDelete | null {
    const now = waiting.current;
    if (!now) return null;
    clearTimeout(now.timer);
    waiting.current = null;
    setHeld(null);
    return now.item;
  }
  /** Sends one delete: at once when no other is on the way, so a screen opened right after reads the menu without it. */
  function deliver(item: HeldDelete): Promise<boolean> {
    const start = () => latest.current(item);
    const run: Promise<boolean> = sending.current ? sending.current.then(start) : start();
    sending.current = run;
    void run.finally(() => { if (sending.current === run) sending.current = null; });
    return run;
  }
  function flush(): Promise<boolean> {
    const item = take();
    return item ? deliver(item) : sending.current ?? Promise.resolve(true);
  }

  useEffect(() => {
    left.current = false;
    return () => { left.current = true; void flush(); };
  }, []);

  return {
    held, gone: gone.current, left, take, deliver, flush,
    /** A delete is on its way: wait for it before sending anything built on the menu. */
    sending: () => sending.current,
    hold(item: HeldDelete) {
      // One Undo at a time: an earlier delete goes now.
      void flush();
      gone.current.add(item.id);
      waiting.current = { item, timer: setTimeout(() => void flush(), UNDO_MS) };
      setHeld(item);
    },
    undo() {
      const item = take();
      if (item) gone.current.delete(item.id);
    },
  };
}
