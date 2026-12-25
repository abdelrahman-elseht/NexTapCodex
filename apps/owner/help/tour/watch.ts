// Watches the page while a lesson runs, and the Pages preview inside it: measures on scroll, resize, keyboard, layout
// and DOM changes, and after animations. Nothing runs while the page is still: a frame is asked for only after a change,
// until two agree.
import { useEffect, useRef, useState } from "react";
import type { World } from "./engine";
import { HELP_ROOT, locate, placeOf, readWorld, topDialog, wrongBox } from "./dom";
import type { Box } from "./place";
import { CUSTOMER_FRAME, EDIT_FRAME, litBox, watchFrame } from "./preview";

export interface Measure {
  /** The lit control, if it is on screen. */
  target: Box | null;
  /** The bar of buttons the control sits in (`data-help-keep`): the bubble covers none of it. */
  keep?: Box;
  /** The page's own dialog is on top and the control is not in it. */
  aside: boolean;
  /** Any dialog or sheet of the page is open (closing one hands focus back to its button). */
  dialog: boolean;
  /** The top dialog is a native modal one: Help has to be drawn inside it to be seen and tapped. */
  modal: boolean;
  /** Where the control sits: the page (under the sticky top bar), the bar itself, a dialog, or the Pages preview. */
  within: "page" | "top" | "dialog" | "preview";
  width: number;
  height: number;
  /** The part of the screen the keyboard does not cover. */
  viewTop: number;
  viewBottom: number;
  keyboard: boolean;
}

export const emptyMeasure: Measure = { target: null, aside: false, dialog: false, modal: false, within: "page", width: 0, height: 0, viewTop: 0, viewBottom: 0, keyboard: false };

export function usePageWatch({ active, screen, anchor, item, onWorld, onFrameTap, onFrameKey }: {
  active: boolean; screen: string; anchor: string | null; item: { current: string | null }; onWorld: (world: World) => void;
  /** Taps and keys inside the preview, which never reach this document. */
  onFrameTap: (target: Element) => void; onFrameKey: (event: KeyboardEvent) => void;
}) {
  const [measure, setMeasure] = useState(emptyMeasure);
  const element = useRef<HTMLElement | null>(null);
  /** The preview the control is in, if it is in one. */
  const frameOf = useRef<HTMLIFrameElement | null>(null);
  /** The page's native modal dialog on top, if any. */
  const modal = useRef<HTMLElement | null>(null);
  const wanted = useRef({ screen, anchor, onWorld, onFrameTap, onFrameKey });
  wanted.current = { screen, anchor, onWorld, onFrameTap, onFrameKey };
  /** The box the page marks wrong, if one is on screen. */
  const marked = useRef<HTMLElement | null>(null);
  const schedule = useRef<() => void>(() => undefined);
  const last = useRef({ world: "", measure: "" });

  useEffect(() => {
    if (!active) { last.current = { world: "", measure: "" }; return; }
    let frame = 0;
    let resized: Element | null = null;
    const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => again());
    const frames = new Map<HTMLIFrameElement, () => void>();
    const followFrames = () => {
      const now = Array.from(document.querySelectorAll<HTMLIFrameElement>(`${EDIT_FRAME},${CUSTOMER_FRAME}`));
      for (const [one, stop] of frames) if (!now.includes(one)) { stop(); frames.delete(one); }
      for (const one of now) {
        if (!frames.has(one)) frames.set(one, watchFrame(one, {
          changed: () => again(), click: (target) => wanted.current.onFrameTap(target), key: (event) => wanted.current.onFrameKey(event),
          lit: () => element.current,
        }));
      }
    };
    const run = () => {
      frame = 0;
      followFrames();
      const { screen: now, anchor: lit, onWorld: report } = wanted.current;
      const viewport = window.visualViewport;
      const width = document.documentElement.clientWidth || window.innerWidth;
      marked.current = wrongBox(document, marked.current, width);
      const world = readWorld(document, now, item.current, width, marked.current);
      item.current = world.item;
      const at = lit ? locate(document, lit, world.item, width, marked.current) : null;
      const found = at?.element ?? null;
      element.current = found;
      frameOf.current = at?.frame ?? null;
      // A part of the preview is followed by the frame's own watcher.
      const sized = at && !at.frame ? found : null;
      if (sized !== resized) { if (resized) sizes?.unobserve(resized); if (sized) sizes?.observe(sized); resized = sized; }
      const dialog = topDialog(document, width);
      modal.current = dialog?.tagName === "DIALOG" ? dialog as HTMLElement : null;
      const spot = at ? placeOf(at.element, at.frame) : null;
      const box = spot && (spot.visible ? litBox(spot.full, spot.visible) : spot.full);
      const around = at && !at.frame ? found?.closest("[data-help-keep]")?.getBoundingClientRect() : undefined;
      const viewTop = Math.round(viewport?.offsetTop ?? 0);
      const viewBottom = Math.round(viewport ? viewTop + viewport.height : window.innerHeight);
      const next: Measure = {
        target: box ? { top: Math.round(box.top), left: Math.round(box.left), width: Math.round(box.width), height: Math.round(box.height) } : null,
        ...(around ? { keep: { top: Math.round(around.top), left: Math.round(around.left), width: Math.round(around.width), height: Math.round(around.height) } } : {}),
        aside: Boolean(dialog && !(found && dialog.contains(found))),
        dialog: Boolean(dialog),
        modal: Boolean(modal.current),
        within: at?.frame ? "preview" : found?.closest('dialog, [role="dialog"]') ? "dialog" : found && document.querySelector("header")?.contains(found) ? "top" : "page", // a screen's own header scrolls under the app's
        width, height: window.innerHeight, viewTop, viewBottom,
        keyboard: window.innerHeight - (viewport?.height ?? window.innerHeight) > 150,
      };
      const worldText = JSON.stringify(world);
      const measureText = JSON.stringify(next);
      if (worldText !== last.current.world) { last.current.world = worldText; report(world); }
      if (measureText !== last.current.measure) { last.current.measure = measureText; setMeasure(next); again(); }
    };
    const again = () => { frame ||= window.requestAnimationFrame(run); };
    schedule.current = again;
    sizes?.observe(document.body);
    const changes = new MutationObserver((records) => {
      // Help's own drawing is not a change of the page.
      if (records.some((record) => !(record.target as Element).closest?.(`[${HELP_ROOT}]`))) again();
    });
    changes.observe(document.body, { childList: true, subtree: true, attributes: true, characterData: true });
    const passive = { capture: true, passive: true } as const;
    const events = ["scroll", "resize", "transitionend", "animationend", "toggle", "focusin", "focusout"];
    events.forEach((name) => window.addEventListener(name, again, passive));
    window.visualViewport?.addEventListener("resize", again);
    window.visualViewport?.addEventListener("scroll", again);
    again();
    return () => {
      window.cancelAnimationFrame(frame);
      changes.disconnect();
      frames.forEach((stop) => stop());
      sizes?.disconnect();
      events.forEach((name) => window.removeEventListener(name, again, passive));
      window.visualViewport?.removeEventListener("resize", again);
      window.visualViewport?.removeEventListener("scroll", again);
      schedule.current = () => undefined;
    };
  }, [active, item]);

  useEffect(() => { schedule.current(); }, [screen, anchor]);
  return { measure, element, frameOf, modal, remeasure: () => schedule.current() };
}
