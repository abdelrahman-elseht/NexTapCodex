// Owns how a change on the Menu times page is saved: shown at once and sent through the screen's own draft save, then 10
// seconds of Undo. A change made while any save runs is sent once nothing does, also after a save that failed. With no
// newer change, a failed save leaves the change on screen and the screen's Save button sends it again.
import { useEffect, useRef, useState, type RefObject } from "react";
import type { CatalogDraft, Locale } from "./catalog-model";
import { restoreTimes, timesState, type TimesState } from "./menu-times/model";
import { UNDO_MS } from "./use-held-delete";

type Done = { words: Record<Locale, string>; back: TimesState };

export function useMenuTimesSave<T extends CatalogDraft>({ drawn, show, run, busy, phase, save, locale }: {
  locale: Locale;
  /** The draft on screen. */
  drawn: RefObject<T | null>;
  show: (draft: T) => void;
  /** Runs a save under the screen's Save button, which then says saving, saved or failed. It does nothing while one runs. */
  run: (save: (refused: (reason: string) => void) => Promise<boolean>) => void;
  /** A save is running now; and `phase` changes when one starts or ends. */
  busy: () => boolean;
  phase: string;
  save: (draft: T, refused: (reason: string) => void) => Promise<boolean>;
}) {
  const [done, setDone] = useState<Done | null>(null);
  const [waiting, setWaiting] = useState(false);
  // What the running save must know of presses made after it started.
  const latest = useRef<{ waiting: boolean; done: Done | null }>({ waiting: false, done: null });
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [done]);

  function send() {
    latest.current.waiting = false; setWaiting(false);
    run(async (refused) => {
      const saved = await save(drawn.current!, refused);
      // After a failure there is no Undo: the times from before the press may no longer be what is stored.
      if (!saved) latest.current.done = null;
      else if (!latest.current.waiting) setDone(latest.current.done);
      return saved;
    });
  }
  useEffect(() => { if (waiting && !busy()) send(); }, [waiting, phase]);

  function apply(change: (draft: T) => T, words: Record<Locale, string> | null) {
    const before = drawn.current!;
    const next = change(before);
    setDone(null);
    latest.current.done = words && { words, back: timesState(before) };
    drawn.current = next; show(next);
    if (!busy()) return send();
    latest.current.waiting = true; setWaiting(true);
  }

  const noUndo = () => { latest.current.done = null; setDone(null); };
  return {
    apply,
    /** Another change was loaded from the server: Undo would put old times over it. */
    noUndo,
    /** The menu is read again: nothing of before is sent or undone. */
    forget: () => { noUndo(); latest.current.waiting = false; setWaiting(false); },
    undo: done && { name: "", said: done.words[locale], onUndo: () => apply((draft) => restoreTimes(draft, done.back), null) },
  };
}
