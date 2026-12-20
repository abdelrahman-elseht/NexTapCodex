// Owns showing the owner's own page, as the Worker renders it for guests (the live editor's customer-view preview, `.../preview?view=customer`,
// optionally in another page style with `&template=`): one frame at full size for the checkpoints and the full-screen style preview, and a
// small scaled one for the style cards. Excludes what the page holds (the draft) and the screens around the frames.
import { useEffect, useRef, useState } from "react";
import { ownerPath } from "@/apps/owner/api";
import { LoadingState } from "@/apps/shared/data-state";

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

/** A small, untouchable copy of the page: the full-size page scaled down to the box's width, mounted only once the box scrolls into view.
 *  `height` cuts the copy to the top of the page (the page step shows just the hero); the style cards show the first 720 px. */
export function ScaledSiteFrame({ src, title, loadingLabel, height = PHONE_HEIGHT }: Omit<FrameProps, "onLoaded" | "className"> & { height?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.44);
  const [near, setNear] = useState(typeof IntersectionObserver === "undefined");
  const [loaded, setLoaded] = useState(false);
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
  return (
    <div ref={box} dir="ltr" className="relative w-full overflow-hidden bg-muted" style={{ height: height * scale }} aria-busy={near && !loaded}>
      {near && (
        <iframe src={src} title={title} tabIndex={-1} data-testid="site-thumb" loading="lazy" frameBorder="0" onLoad={() => setLoaded(true)}
          className="pointer-events-none absolute start-0 top-0 block border-0 bg-background" style={{ width: PHONE_WIDTH, height, transform: `scale(${scale})`, transformOrigin: "top left" }} />
      )}
      {!(near && loaded) && <div aria-hidden="true" className="absolute inset-0 grid content-center bg-muted p-2 text-center text-xs text-muted-foreground">{near ? loadingLabel : ""}</div>}
    </div>
  );
}
