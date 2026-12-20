// Owns showing the owner's own page, as the Worker renders it for guests (the live editor's customer-view preview, `.../preview?view=customer`,
// optionally in another page style with `&template=`): one frame at full size for the checkpoints and the full-screen style preview, and a
// small scaled one for the style cards. Excludes what the page holds (the draft) and the screens around the frames.
import { useEffect, useRef, useState } from "react";
import { ownerPath } from "@/apps/owner/api";
import { LoadingState } from "@/apps/shared/data-state";
import { FRAME_STALL_MS, FRAME_STARTS, thumbnailGate } from "./frame-gate";

export type FrameTarget = { businessId: string; pageId: string };
/** The draft page as guests would see it. `template` shows it in another page style (nothing is saved); `nonce` forces a fresh load after the draft changed. */
export function pageSrc({ businessId, pageId }: FrameTarget, options: { template?: string | null; nonce?: string | number } = {}): string {
  const query = new URLSearchParams({ view: "customer" });
  if (options.template) query.set("template", options.template);
  if (options.nonce !== undefined) query.set("v", String(options.nonce));
  return ownerPath(businessId, pageId, `/preview?${query.toString()}`);
}

type FrameProps = { src: string; title: string; loadingLabel: string; onLoaded?: (doc: Document) => void; className?: string };

/** The page at full size; the loading state shows until the document has loaded. */
export function SiteFrame({ src, title, loadingLabel, onLoaded, className = "" }: FrameProps) {
  const [loaded, setLoaded] = useState(false);
  useEffect(() => setLoaded(false), [src]);
  return (
    <div className={`relative overflow-hidden bg-background ${className}`} aria-busy={!loaded}>
      <iframe src={src} title={title} data-testid="site-frame" frameBorder="0" className="absolute inset-0 block size-full border-0 bg-background"
        onLoad={(event) => { setLoaded(true); const doc = event.currentTarget.contentDocument; if (doc) onLoaded?.(doc); }} />
      {!loaded && <div className="pointer-events-none absolute inset-0 grid content-center bg-background p-4"><LoadingState label={loadingLabel} /></div>}
    </div>
  );
}

const PHONE_WIDTH = 390;
const PHONE_HEIGHT = 720;

type ScaledProps = Omit<FrameProps, "onLoaded" | "className"> & { height?: number; retryLabel?: string };

/** A small, untouchable copy of the page: the full-size page scaled down to the box's width, mounted only once the box scrolls into view
 *  and has had its turn at loading (frame-gate.ts: two at a time). A load that has not finished after FRAME_STALL_MS starts again; after
 *  FRAME_STARTS starts the box offers a retry instead of waiting on "preparing" for good. `height` cuts the copy to the top of the page
 *  (the page step shows just the hero); the style cards show the first 720 px. */
export function ScaledSiteFrame({ src, title, loadingLabel, retryLabel = loadingLabel, height = PHONE_HEIGHT }: ScaledProps) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.44);
  const [near, setNear] = useState(typeof IntersectionObserver === "undefined");
  const [loaded, setLoaded] = useState(false);
  const [turn, setTurn] = useState(false);
  const [start, setStart] = useState(0);
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    setScale(element.clientWidth / PHONE_WIDTH || 0.44);
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => setScale(element.clientWidth / PHONE_WIDTH || 0.44));
    resize?.observe(element);
    const watch = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((entries) => { if (entries.some((entry) => entry.isIntersecting)) setNear(true); }, { rootMargin: "200px" });
    watch?.observe(element);
    return () => { resize?.disconnect(); watch?.disconnect(); };
  }, []);
  const stalled = start >= FRAME_STARTS;
  // A new address (the draft changed) loads again from the first start.
  useEffect(() => { setLoaded(false); setStart(0); }, [src]);
  // The frame holds one of the gate's places from when it wants to load until it has loaded.
  useEffect(() => {
    if (!near || loaded || stalled) return;
    let live = true;
    let free: (() => void) | null = null;
    void thumbnailGate.acquire().then((release) => { if (live) { free = release; setTurn(true); } else release(); });
    return () => { live = false; free?.(); };
  }, [near, loaded, stalled, src, start]);
  // A load that has not finished in time is started again, a few times.
  useEffect(() => {
    if (!turn || loaded || stalled) return;
    const timer = window.setTimeout(() => { setTurn(false); setStart((value) => value + 1); }, FRAME_STALL_MS);
    return () => window.clearTimeout(timer);
  }, [turn, loaded, stalled, src, start]);
  const showFrame = near && turn && !stalled;
  return (
    <div ref={box} dir="ltr" className="relative w-full overflow-hidden bg-muted" style={{ height: height * scale }} aria-busy={near && !loaded && !stalled}>
      {showFrame && (
        <iframe key={start} src={src} title={title} tabIndex={-1} data-testid="site-thumb" frameBorder="0" onLoad={() => setLoaded(true)}
          className="pointer-events-none absolute start-0 top-0 block border-0 bg-background" style={{ width: PHONE_WIDTH, height, transform: `scale(${scale})`, transformOrigin: "top left" }} />
      )}
      {stalled
        ? <button type="button" onClick={() => { setTurn(false); setStart(0); }} className="absolute inset-0 grid place-content-center bg-muted p-2 text-center text-xs font-semibold text-foreground">{retryLabel}</button>
        : !(showFrame && loaded) && <div aria-hidden="true" className="absolute inset-0 grid content-center bg-muted p-2 text-center text-xs text-muted-foreground">{near ? loadingLabel : ""}</div>}
    </div>
  );
}
