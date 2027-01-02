// Owns a piece of the owner's real page inside a setup screen (the questions part, one service card): the page is drawn in
// the browser from the model given here (today's setup's browser-preview.ts, so nothing is saved or rendered on the
// Worker), then everything but the piece is hidden and the picture is cut to it. When it cannot be drawn here, no picture
// is shown. Excludes what goes into the model (each screen).
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { cn } from "@/apps/shared/utils";
import { stableJson } from "@/apps/owner/autosave";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { useBrowserPreview } from "../../onboarding/browser-preview";

/** Typing redraws the picture once the owner pauses. */
const REDRAW_AFTER_MS = 350;

/** The page as HTML for this model, in `viewer`'s language; null while the drawing is loading or when there is none. */
export function usePageDrawing({ model, businessId, pageId, viewer }: { model: ProfileModel; businessId: string; pageId: string; viewer: "en" | "ar" }): { html: string | null; failed: boolean } {
  const key = stableJson(model);
  // the same content keeps the same object, so the page is drawn only for a real change
  const same = useMemo(() => model, [key]);
  const [settled, setSettled] = useState(same);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(same), REDRAW_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [same]);
  const { draw, ready, failed } = useBrowserPreview({ active: true, model: settled, businessId, pageId });
  const html = useMemo(() => (ready ? draw({ viewer }) : null), [ready, draw, viewer]);
  return { html, failed };
}

/** Hides everything around `selector` and returns it. */
export function isolate(doc: Document, selector: string): HTMLElement | null {
  const target = doc.querySelector<HTMLElement>(selector);
  if (!target) return null;
  const still = doc.createElement("style");
  still.textContent = "*,*::before,*::after{transition:none!important;animation:none!important}html,body{margin:0!important;padding:0!important;min-height:0!important;overflow:hidden!important}";
  doc.head.appendChild(still);
  let node: Element = target;
  while (node !== doc.body && node.parentElement) {
    for (const sibling of Array.from(node.parentElement.children)) {
      if (sibling !== node && !/^(SCRIPT|STYLE|LINK)$/.test(sibling.tagName)) (sibling as HTMLElement).style.setProperty("display", "none", "important");
    }
    node = node.parentElement;
    if (node !== doc.body) for (const [name, value] of [["margin", "0"], ["padding", "0"], ["min-height", "0"], ["height", "auto"], ["transform", "none"]] as const) (node as HTMLElement).style.setProperty(name, value, "important");
  }
  return target;
}

type Box = { x: number; y: number; width: number; height: number };

function Frame({ html, prepare, width, shown, onReady, title }: { html: string; prepare: (doc: Document) => HTMLElement | null; width: number; shown: boolean; onReady: (ratio: number | null) => void; title: string }) {
  const [box, setBox] = useState<Box | null>(null);
  const scale = box && width ? width / box.width : 0;
  const style: CSSProperties = box && scale
    ? { width: 390, height: 844, transformOrigin: "0 0", transform: `scale(${scale}) translate(${-box.x}px, ${-box.y}px)` }
    : { width: 390, height: 844 };
  return (
    <iframe srcDoc={html} title={title} tabIndex={-1} frameBorder="0" className="pointer-events-none absolute top-0 left-0 block border-0" style={{ ...style, visibility: shown && box ? "visible" : "hidden" }}
      onLoad={(event) => {
        const doc = event.currentTarget.contentDocument;
        const target = doc && prepare(doc);
        if (!target) { onReady(null); return; }
        const rect = target.getBoundingClientRect();
        if (!rect.width || !rect.height) { onReady(null); return; }
        setBox({ x: rect.x, y: rect.y, width: rect.width, height: rect.height });
        onReady(rect.height / rect.width);
      }} />
  );
}

type Cut = (doc: Document) => HTMLElement | null;

/** The piece `prepare` keeps of the drawn page, at the width of its place; `ratio` (height over width) holds the space
 *  until it is drawn. A change of the page or of `prepare` (a card turned over) draws a new frame, shown only once it is
 *  ready, so typing never blinks; a frame is never cut twice (the page's card does not redraw itself when turned late). */
export function PartPicture({ html, prepare, ratio, label, cut }: { html: string | null; prepare: Cut; ratio: number; label: string; /** The piece has an edge of its own: no rounded box around it. */ cut?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    setWidth(element.clientWidth);
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => setWidth(element.clientWidth));
    resize?.observe(element);
    return () => resize?.disconnect();
  }, []);
  const [live, setLive] = useState<{ html: string; prepare: Cut; ratio: number } | null>(null);
  const isLive = (item: { html: string; prepare: Cut }) => item.html === live?.html && item.prepare === live?.prepare;
  const frames = [...(live ? [{ html: live.html, prepare: live.prepare }] : []), ...(html && !isLive({ html, prepare }) ? [{ html, prepare }] : [])];
  // only the frames shown now are remembered, so typing does not pile up old pages
  const made = useRef(0);
  const kept = useRef<Array<{ html: string; prepare: Cut; key: number }>>([]);
  const keyed = frames.map((item) => ({ ...item, key: kept.current.find((old) => old.html === item.html && old.prepare === item.prepare)?.key ?? ++made.current }));
  kept.current = keyed;
  return (
    <div ref={box} dir="ltr" data-part-picture role="img" aria-label={label} className={cn("relative w-full overflow-hidden", !(cut && live) && "rounded-2xl bg-muted")} style={{ height: width * (live?.ratio ?? ratio) }}>
      {keyed.map((item) => (
        <Frame key={item.key} html={item.html} prepare={item.prepare} width={width} title={label} shown={isLive(item)}
          onReady={(next) => { if (next !== null) setLive({ html: item.html, prepare: item.prepare, ratio: next }); }} />
      ))}
    </div>
  );
}
