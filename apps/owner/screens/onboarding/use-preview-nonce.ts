// Owns when the wizard's page previews may load: the preview shows the saved draft, so a frame is shown only after the
// draft's saves have finished, and loads again (a new `nonce`) a moment after the owner's next edit. Excludes the frames (site-frame.tsx).
import { useEffect, useRef, useState } from "react";

const RELOAD_AFTER_EDIT_MS = 1500;

/** `active` is whether a preview is on screen; `changed` is anything that changes when the draft does (the model). `flush` resolves when saving is done. */
export function usePreviewNonce(active: boolean, changed: unknown, flush: () => Promise<void>): { nonce: number; ready: boolean } {
  const [state, setState] = useState({ nonce: 0, ready: false });
  const shown = useRef(false);
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => {
    if (!active) { shown.current = false; setState((current) => (current.ready ? { ...current, ready: false } : current)); return; }
    let live = true;
    // The first load waits for nothing but the saves; later ones also wait for the owner to stop typing.
    const timer = window.setTimeout(() => {
      void flushRef.current().catch(() => undefined).then(() => { if (live) { shown.current = true; setState((current) => ({ nonce: current.nonce + 1, ready: true })); } });
    }, shown.current ? RELOAD_AFTER_EDIT_MS : 0);
    return () => { live = false; window.clearTimeout(timer); };
  }, [active, changed]);
  return state;
}
