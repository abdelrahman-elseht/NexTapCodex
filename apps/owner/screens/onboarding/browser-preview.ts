// Owns drawing the setup wizard's page previews in the owner's browser (owner decision 2026-12-21): the page is drawn from the draft the
// wizard holds and one read of what the Worker knows beside it (GET .../preview/context), with the Worker's own pure step
// (domain/preview-page.ts), so every edit shows without a save or a render on the Worker. The drawing code is a chunk of its own, loaded
// only when a preview step opens, once. The context is read again when a preview step opens (the catalog may have changed) and when the
// draft shows a photo the context does not know yet. Any failure falls back to the Worker's preview (site-frame.tsx `pageSrc`).
// Excludes the frames (site-frame.tsx) and when they draw again (use-preview-nonce.ts).
import { useCallback, useEffect, useRef, useState } from "react";
import { ownerGet } from "@/apps/owner/api";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import type { PreviewContext, previewPageHtml } from "@/workers/phase1-foundation/src/domain/preview-page";

type Renderer = { previewPageHtml: typeof previewPageHtml };
let renderer: Promise<Renderer> | null = null;
/** The drawing code, loaded once and kept. */
export function loadPreviewRenderer(): Promise<Renderer> {
  renderer ??= import("@/workers/phase1-foundation/src/domain/preview-page").catch((error: unknown) => { renderer = null; throw error; });
  return renderer;
}

/** The language switch's link inside a drawn page: a hash the frame catches (site-frame.tsx), never a navigation away from the drawn page. */
export const LANGUAGE_HASH = "#nextap-lang-";

/** The switch leads to the other language, and back again from it (no language: the one the page opened in). */
export const languageSwitchHash = (target: "en" | "ar", showingSecond: boolean) => `${LANGUAGE_HASH}${showingSecond ? "" : target}`;

/** Every photo id the draft refers to. */
function mediaIdsOf(value: unknown, into: Set<string> = new Set()): Set<string> {
  if (Array.isArray(value)) { for (const item of value) mediaIdsOf(item, into); return into; }
  if (!value || typeof value !== "object") return into;
  const record = value as Record<string, unknown>;
  if (typeof record.mediaAssetId === "string") into.add(record.mediaAssetId);
  for (const child of Object.values(record)) mediaIdsOf(child, into);
  return into;
}

/** Whether the draft shows a photo the context has no facts for (a photo uploaded since it was read), leaving out the ids already asked
 *  about: a photo the Worker does not know (removed, or not this page's) is never asked about twice, so a read never repeats in a loop. */
export function needsNewContext(model: ProfileModel, context: PreviewContext, asked: ReadonlySet<string> = new Set()): boolean {
  for (const id of mediaIdsOf(model)) if (!Object.prototype.hasOwnProperty.call(context.media, id) && !asked.has(id)) return true;
  return false;
}

export type DrawOptions = { template?: string | null; lang?: string | null; /** The wizard's language: the page opens in it. */ viewer?: "en" | "ar" | null;
  /** False draws the owner's editing view, where an empty part shows examples. */ customer?: boolean };
export type BrowserPreview = {
  /** True once the context and the drawing code are here: frames may draw from `draw`. False while loading, and for good after a failure (frames use the Worker). */
  ready: boolean;
  /** A preview step is open and the first drawing is still loading: frames wait and load nothing (site-frame.tsx `waiting`). */
  pending: boolean;
  /** For good after a failure, or a first load slower than PREVIEW_WAIT_MS: the frames load the Worker's preview. */
  failed: boolean;
  /** What the Worker knows beside the draft, once read (the full-page demo draws with it). */
  context?: PreviewContext | null;
  /** The page's HTML for these options, or null when it cannot be drawn here (the frame then uses the Worker's preview). */
  draw: (options?: DrawOptions) => string | null;
};

/** How long the frames wait for the first drawing before they load the Worker's preview instead (a weak phone on a slow network). */
export const PREVIEW_WAIT_MS = 15_000;
/** A preview step opened again this soon after the last read reuses it (going back and forth between steps re-read it every time: 6 reads in browser round 3). */
export const CONTEXT_FRESH_MS = 30_000;

/** The in-browser preview while `active` (a preview step is on screen) for the draft `model`. */
export function useBrowserPreview({ active, model, businessId, pageId }: { active: boolean; model: ProfileModel; businessId: string; pageId: string }): BrowserPreview {
  const [context, setContext] = useState<PreviewContext | null>(null);
  const [render, setRender] = useState<Renderer | null>(null);
  const [failed, setFailed] = useState(false);
  const [reads, setReads] = useState(0);
  const modelRef = useRef(model);
  modelRef.current = model;
  const reading = useRef(false);
  // the photo ids the draft held when the context was last asked for
  const asked = useRef<Set<string>>(new Set());
  const readAt = useRef(0);
  // A preview step opening reads the context again (the catalog may have changed), unless the last read is still fresh; leaving it keeps the last one, unused.
  useEffect(() => { if (active && Date.now() - readAt.current > CONTEXT_FRESH_MS) setReads((value) => value + 1); }, [active]);
  // The first drawing slower than PREVIEW_WAIT_MS: the frames load the Worker's preview from then on (a late drawing is not swapped in).
  const drawable = Boolean(context && render);
  useEffect(() => {
    if (!active || drawable || failed) return;
    const timer = window.setTimeout(() => setFailed(true), PREVIEW_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [active, drawable, failed]);
  useEffect(() => {
    if (!active || reads === 0 || failed) return;
    let live = true;
    reading.current = true;
    asked.current = mediaIdsOf(modelRef.current);
    Promise.all([ownerGet<PreviewContext>(businessId, pageId, "/preview/context?view=customer"), loadPreviewRenderer()])
      .then(([loaded, module]) => { if (live) { readAt.current = Date.now(); setContext(loaded); setRender(() => module); } })
      .catch(() => { if (live) setFailed(true); })
      .finally(() => { reading.current = false; });
    return () => { live = false; };
  }, [active, reads, failed, businessId, pageId]);
  // A photo uploaded since the read: read once more, so the page shows it with its own type and blurred preview.
  useEffect(() => {
    if (active && context && !reading.current && needsNewContext(model, context, asked.current)) setReads((value) => value + 1);
  }, [active, context, model]);
  const draw = useCallback((options: DrawOptions = {}): string | null => {
    if (!context || !render) return null;
    try {
      return render.previewPageHtml(model as unknown as Parameters<Renderer["previewPageHtml"]>[0], context, {
        customer: options.customer ?? true, lang: options.lang ?? null, template: options.template ?? null, viewer: options.viewer ?? null, languageSwitchHref: languageSwitchHash,
      });
    } catch { return null; }
  }, [context, render, model]);
  return { ready: drawable && !failed, pending: active && !drawable && !failed, failed, context: failed ? null : context, draw };
}
