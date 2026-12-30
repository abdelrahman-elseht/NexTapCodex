// Owns how a change on the Menu times page is saved: shown at once and sent through the screen's own draft save, one
// request at a time (a second press while one runs is sent after it), then 10 seconds of Undo. A save that fails leaves
// the change on screen, and the screen's Save button sends it again.
import { useEffect, useRef, useState, type RefObject } from "react";
import type { CatalogDraft, Locale } from "./catalog-model";
import { restoreTimes, timesState, type TimesState } from "./menu-times/model";
import { UNDO_MS } from "./use-held-delete";

type Done = { words: Record<Locale, string>; back: TimesState };

export function useMenuTimesSave<T extends CatalogDraft>({ drawn, show, run, save, locale }: {
  locale: Locale;
  /** The draft on screen. */
  drawn: RefObject<T | null>;
  show: (draft: T) => void;
  /** Runs a save under the screen's Save button, which then says saving, saved or failed. */
  run: (save: (refused: (reason: string) => void) => Promise<boolean>) => void;
  save: (draft: T, refused: (reason: string) => void) => Promise<boolean>;
}) {
  const [done, setDone] = useState<Done | null>(null);
  const queue = useRef<{ running: boolean; again: boolean; done: Done | null }>({ running: false, again: false, done: null });
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [done]);

  function apply(change: (draft: T) => T, words: Record<Locale, string> | null) {
    const before = drawn.current!;
    const next = change(before);
    setDone(null);
    queue.current.done = words && { words, back: timesState(before) };
    drawn.current = next; show(next);
    if (queue.current.running) { queue.current.again = true; return; }
    run(async (refused) => {
      queue.current.running = true;
      let saved = false;
      try {
        do { queue.current.again = false; saved = await save(drawn.current!, refused); } while (saved && queue.current.again);
      } finally { queue.current.running = false; }
      if (saved) setDone(queue.current.done);
      return saved;
    });
  }

  return {
    apply,
    forget: () => setDone(null),
    undo: done && { name: "", said: done.words[locale], onUndo: () => apply((draft) => restoreTimes(draft, done.back), null) },
  };
}
