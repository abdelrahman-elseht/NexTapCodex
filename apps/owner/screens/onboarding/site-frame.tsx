// Owns showing the owner's own page, as the Worker renders it for guests (the live editor's customer-view preview, `.../preview?view=customer`,
// optionally in another page style with `&template=`): one frame at full size for the checkpoints and the full-screen style preview, and a
// small scaled one for the style cards. A frame given `draw` shows the page as drawn in the browser (browser-preview.ts) instead of loading
// it from the Worker (it draws again only when `src`, which names the draft's version, style and language, changes, and a small copy only once near the screen); a tap on its language switch is caught and handed to `onLanguage`. Excludes what the page holds (the draft) and the screens around the frames.
import { useEffect, useMemo, useRef, useState } from "react";
import { ownerPath } from "@/apps/owner/api";
import { LoadingState } from "@/apps/shared/data-state";
import { LANGUAGE_HASH } from "./browser-preview";

/** The page a frame draws; `viewer` is the wizard's own language, which the drawn page opens in (its language switch still works). */
export type FrameTarget = { businessId: string; pageId: string; viewer?: "en" | "ar" };
/** The draft page as guests would see it. `template` shows it in another page style (nothing is saved); `nonce` forces a fresh load after the draft changed. */
export function pageSrc({ businessId, pageId, viewer }: FrameTarget, options: { template?: string | null; nonce?: string | number; lang?: string | null } = {}): string {
  const query = new URLSearchParams({ view: "customer" });
  if (options.template) query.set("template", options.template);
  if (viewer) query.set("viewer", viewer);
  if (options.lang) query.set("lang", options.lang);
  if (options.nonce !== undefined) query.set("v", String(options.nonce));
  return ownerPath(businessId, pageId, `/preview?${query.toString()}`);
}

type FrameProps = { src: string; /** Draws the page in the browser; its HTML is shown instead of loading `src` (null: load `src`). Called again only when `src` changes. */ draw?: (() => string | null) | null;
  /** The frame's sandbox (the full-page preview, which must do nothing real). */ sandbox?: string;
  /** The browser drawing is still loading: show the loading state and load nothing, so the frame never loads the Worker's page only to swap it for the drawn one (browser round 3: 12 Worker loads, 526 aborted script requests). */ waiting?: boolean; title: string; loadingLabel: string; onLoaded?: (doc: Document) => void; /** A tap on the drawn page's language switch. */ onLanguage?: (language: string) => void; className?: string };

/** Catches a tap on a drawn page's language switch (its link is a LANGUAGE_HASH hash, never a navigation). */
function catchLanguage(doc: Document, onLanguage: ((language: string) => void) | undefined) {
  if (!onLanguage) return;
  doc.addEventListener("click", (event) => {
    const link = (event.target as Element | null)?.closest?.(`a[href^="${LANGUAGE_HASH}"]`);
    if (!link) return;
    event.preventDefault();
    onLanguage(link.getAttribute("href")!.slice(LANGUAGE_HASH.length));
  });
}

/** What a frame loads: the drawn document when there is one, else the Worker's address; null while it loads nothing. A frame shows "loading" again only
 *  when this changes, since a new nonce with the same drawn document fires no new load event. */
export const frameContent = (shown: boolean, html: string | null, src: string): string | null => (shown ? html ?? src : null);

/** The page at full size; the loading state shows until the document has loaded. */
export function SiteFrame({ src, draw, waiting = false, title, loadingLabel, onLoaded, onLanguage, className = "", sandbox }: FrameProps) {
  const [loaded, setLoaded] = useState(false);
  const drawRef = useRef(draw);
  drawRef.current = draw;
  // drawn again only for a new `src` (the draft's version, style or language), never per render
  const html = useMemo(() => (waiting ? null : drawRef.current?.() ?? null), [src, Boolean(draw), waiting]);
  // reset only when what the frame loads changes: a new nonce in `src` with the same drawn document fires no new load, and the box would show
  // "loading" for good (browser round 5: the hero showed retry 22 s after an edit and redrew only at 55 s)
  const content = frameContent(!waiting, html, src);
  useEffect(() => setLoaded(false), [content]);
  return (
    <div className={`relative overflow-hidden bg-background ${className}`} aria-busy={!loaded}>
      {!waiting && <iframe {...(sandbox ? { sandbox } : {})} {...(html ? { srcDoc: html } : { src })} title={title} data-testid="site-frame" data-drawn={html ? "browser" : "worker"} frameBorder="0" className="absolute inset-0 block size-full border-0 bg-background"
        onLoad={(event) => { setLoaded(true); const doc = event.currentTarget.contentDocument; if (doc) { catchLanguage(doc, onLanguage); onLoaded?.(doc); } }} />}
      {!loaded && <div className="pointer-events-none absolute inset-0 grid content-center bg-background p-4"><LoadingState label={loadingLabel} /></div>}
    </div>
  );
}

const PHONE_WIDTH = 390;
const PHONE_HEIGHT = 720;

type ScaledProps = Omit<FrameProps, "onLoaded" | "className" | "onLanguage" | "sandbox"> & { height?: number; retryLabel?: string; /** Drop the frame again once it is far from the screen (the style strip, which can list many). */ release?: boolean };

/** How long a small copy may take to load before the box offers a retry instead of "preparing" for good. */
const FRAME_STALL_MS = 20_000;

/** A small, untouchable copy of the page: the full-size page scaled down to the box's width, mounted only once the box is within 200 px of the
 *  screen (a card further down stays an empty box until the owner scrolls near it; a full-page screenshot is what catches one mid-start).
 *  A load that has not finished after FRAME_STALL_MS offers a retry. `height` cuts the copy to the top of the page (the page step shows just
 *  the hero); the style cards show the first 720 px. */
export function ScaledSiteFrame({ src, draw, waiting = false, title, loadingLabel, retryLabel = loadingLabel, height = PHONE_HEIGHT, release = false }: ScaledProps) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.44);
  const [near, setNear] = useState(typeof IntersectionObserver === "undefined");
  const [loaded, setLoaded] = useState(false);
  const [stalled, setStalled] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const drawRef = useRef(draw);
  drawRef.current = draw;
  // drawn only once the box is near the screen, and again only for a new `src`: a card far below costs no work on a weak phone
  const html = useMemo(() => (near && !waiting ? drawRef.current?.() ?? null : null), [near, src, Boolean(draw), waiting]);
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    setScale(element.clientWidth / PHONE_WIDTH || 0.44);
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => setScale(element.clientWidth / PHONE_WIDTH || 0.44));
    resize?.observe(element);
    const watch = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((entries) => {
      if (release) setNear(entries.at(-1)?.isIntersecting === true);
      else if (entries.some((entry) => entry.isIntersecting)) setNear(true);
    }, { rootMargin: "200px" });
    watch?.observe(element);
    return () => { resize?.disconnect(); watch?.disconnect(); };
  }, [release]);
  // A new address (the draft changed) loads again from the start.
  const content = frameContent(near && !waiting, html, src); // as in SiteFrame: same document, same load
  useEffect(() => { setLoaded(false); setStalled(false); }, [content]);
  useEffect(() => {
    if (!near || waiting || loaded || stalled) return;
    const timer = window.setTimeout(() => setStalled(true), FRAME_STALL_MS);
    return () => window.clearTimeout(timer);
  }, [near, waiting, loaded, stalled, content, attempt]);
  return (
    <div ref={box} dir="ltr" className="relative w-full overflow-hidden bg-muted" style={{ height: height * scale }} aria-busy={near && !loaded && !stalled}>
      {near && !waiting && !stalled && (
        <iframe key={attempt} {...(html ? { srcDoc: html } : { src })} title={title} tabIndex={-1} data-testid="site-thumb" data-drawn={html ? "browser" : "worker"} frameBorder="0" onLoad={() => setLoaded(true)}
          className="pointer-events-none absolute start-0 top-0 block border-0 bg-background" style={{ width: PHONE_WIDTH, height, transform: `scale(${scale})`, transformOrigin: "top left" }} />
      )}
      {stalled
        ? <button type="button" onClick={() => { setStalled(false); setAttempt((value) => value + 1); }} className="absolute inset-0 grid place-content-center bg-muted p-2 text-center text-xs font-semibold text-foreground">{retryLabel}</button>
        : !(near && loaded) && <div aria-hidden="true" className="absolute inset-0 grid content-center bg-muted p-2 text-center text-xs text-muted-foreground">{near ? loadingLabel : ""}</div>}
    </div>
  );
}
