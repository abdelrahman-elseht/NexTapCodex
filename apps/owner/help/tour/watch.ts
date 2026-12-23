// Watches the page while a lesson runs: measures on scroll, resize, keyboard, layout and DOM changes, and after
// animations. Nothing runs while the page is still: a frame is asked for only after a change, until two agree.
import { useEffect, useRef, useState } from "react";
import type { World } from "./engine";
import { findAnchor, HELP_ROOT, readWorld, topDialog } from "./dom";
import type { Box } from "./place";

export interface Measure {
  /** The lit control, if it is on screen. */
  target: Box | null;
  /** The page's own dialog is on top and the control is not in it. */
  aside: boolean;
  /** Any dialog or sheet of the page is open (closing one hands focus back to its button). */
  dialog: boolean;
  /** Where the control sits: the page (under the sticky top bar), the bar itself, or a dialog. */
  within: "page" | "top" | "dialog";
  width: number;
  height: number;
  /** The part of the screen the keyboard does not cover. */
  viewTop: number;
  viewBottom: number;
  keyboard: boolean;
}

export const emptyMeasure: Measure = { target: null, aside: false, dialog: false, within: "page", width: 0, height: 0, viewTop: 0, viewBottom: 0, keyboard: false };

export function usePageWatch({ active, screen, anchor, item, onWorld }: {
  active: boolean; screen: string; anchor: string | null; item: { current: string | null }; onWorld: (world: World) => void;
}) {
  const [measure, setMeasure] = useState(emptyMeasure);
  const element = useRef<HTMLElement | null>(null);
  const wanted = useRef({ screen, anchor, onWorld });
  wanted.current = { screen, anchor, onWorld };
  const schedule = useRef<() => void>(() => undefined);
  const last = useRef({ world: "", measure: "" });

  useEffect(() => {
    if (!active) { last.current = { world: "", measure: "" }; return; }
    let frame = 0;
    let resized: Element | null = null;
    const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => again());
    const run = () => {
      frame = 0;
      const { screen: now, anchor: lit, onWorld: report } = wanted.current;
      const viewport = window.visualViewport;
      const width = document.documentElement.clientWidth || window.innerWidth;
      const world = readWorld(document, now, item.current, width);
      item.current = world.item;
      const found = lit ? findAnchor(document, lit, world.item, width) : null;
      element.current = found;
      if (found !== resized) { if (resized) sizes?.unobserve(resized); if (found) sizes?.observe(found); resized = found; }
      const dialog = topDialog(document, width);
      const box = found?.getBoundingClientRect();
      const viewTop = Math.round(viewport?.offsetTop ?? 0);
      const viewBottom = Math.round(viewport ? viewTop + viewport.height : window.innerHeight);
      const next: Measure = {
        target: box ? { top: Math.round(box.top), left: Math.round(box.left), width: Math.round(box.width), height: Math.round(box.height) } : null,
        aside: Boolean(dialog && !(found && dialog.contains(found))),
        dialog: Boolean(dialog),
        within: found?.closest('[role="dialog"]') ? "dialog" : found?.closest("header") ? "top" : "page",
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
    const events = ["scroll", "resize", "transitionend", "animationend", "toggle"];
    events.forEach((name) => window.addEventListener(name, again, passive));
    window.visualViewport?.addEventListener("resize", again);
    window.visualViewport?.addEventListener("scroll", again);
    again();
    return () => {
      window.cancelAnimationFrame(frame);
      changes.disconnect();
      sizes?.disconnect();
      events.forEach((name) => window.removeEventListener(name, again, passive));
      window.visualViewport?.removeEventListener("resize", again);
      window.visualViewport?.removeEventListener("scroll", again);
      schedule.current = () => undefined;
    };
  }, [active, item]);

  useEffect(() => { schedule.current(); }, [screen, anchor]);
  return { measure, element, remeasure: () => schedule.current() };
}
