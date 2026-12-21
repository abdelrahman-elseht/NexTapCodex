// Owns when the wizard's page previews may load: the preview shows the saved draft, so a frame is shown only after the
// draft's saves have finished, and loads again (a new `nonce`) a moment after the owner's next edit of what that frame shows
// (`previewKeys`: the About never reloads a frame, and the style cards reload only for a new logo or cover), since each load is
// a save and a full render on the Worker. Excludes the frames (site-frame.tsx).
import { stableJson } from "@/apps/owner/autosave";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { useEffect, useRef, useState } from "react";

const RELOAD_AFTER_EDIT_MS = 2500;

/** What each kind of frame shows of the draft: a frame loads again only when its key changes. The hero and the full previews show
 *  everything but the About while the owner is on the page step (the About is typed there and sits below the hero); the style cards show the
 *  page's look, which the logo and cover decide, and a name typed is not worth reloading every card for. */
export function previewKeys(model: ProfileModel): { page: string; cards: string } {
  const shown: Record<string, unknown> = { ...model };
  delete shown.about;
  return { page: stableJson(shown), cards: stableJson({ logo: model.logo, cover: model.cover, language: model.language }) };
}

/** `active` is whether a preview is on screen; `changed` is what the frame shows (a `previewKeys` key). `flush` resolves when saving is done. */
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
