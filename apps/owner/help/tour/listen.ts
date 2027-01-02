// What the owner does on the page during a lesson: taps and finished fields. Listens only; nothing is prevented,
// changed or pressed on the owner's behalf.
import { useEffect, useRef } from "react";
import { HELP_ROOT } from "./dom";
import type { Event as EngineEvent } from "./engine";

type Field = HTMLInputElement | HTMLTextAreaElement;
const isField = (node: unknown): node is Field => {
  const name = (node as Element | null)?.tagName;
  return name === "INPUT" || name === "TEXTAREA";
};

/** The event for a field the owner has left: a value the app accepts (its own error keeps the step), either new or, when
 *  the owner went into the field (`visited`), left as it was because it is already right. */
export function fieldFinished({ element, before, visited }: { element: Field; before: string; visited?: boolean }): EngineEvent | null {
  const anchor = element.closest("[data-help]")?.getAttribute("data-help");
  const nothingEntered = element.value === before && !(visited && element.value.trim());
  if (!anchor || nothingEntered || element.getAttribute("aria-invalid") === "true") return null;
  return { type: "fill", anchor, value: element.value };
}

const SWALLOW_MS = 500;
/** After a button of Help that changes the page under it: the second tap of a double tap would press what is there now. */
export function swallowTaps(ms = SWALLOW_MS): void {
  const stop = (event: Event) => { event.preventDefault(); event.stopImmediatePropagation(); };
  const events = ["pointerdown", "mousedown", "click"];
  events.forEach((name) => window.addEventListener(name, stop, true));
  window.setTimeout(() => events.forEach((name) => window.removeEventListener(name, stop, true)), ms);
}

export function useOwnerActions({ active, item, dispatch, onEscape, remeasure }: {
  active: boolean; item: { current: string | null }; dispatch: (event: EngineEvent) => void; onEscape: (event: KeyboardEvent) => void; remeasure: () => void;
}) {
  const field = useRef<{ element: Field; before: string; visited: true } | null>(null);
  const latest = useRef({ dispatch, onEscape, remeasure });
  latest.current = { dispatch, onEscape, remeasure };

  useEffect(() => {
    if (!active) return;
    const remember = (node: unknown) => {
      if (isField(node) && !node.closest(`[${HELP_ROOT}]`)) field.current = { element: node, before: node.value, visited: true };
    };
    remember(document.activeElement);
    const click = (event: MouseEvent) => {
      const target = event.target as Element;
      if (!target.closest || target.closest(`[${HELP_ROOT}]`)) return;
      item.current = target.closest("[data-help-item]")?.getAttribute("data-help-item") ?? item.current;
      for (let marked = target.closest("[data-help]"); marked; marked = marked.parentElement?.closest("[data-help]") ?? null) {
        latest.current.dispatch({ type: "tap", anchor: marked.getAttribute("data-help")! });
      }
      latest.current.remeasure();
    };
    const focusIn = (event: FocusEvent) => remember(event.target);
    const focusOut = (event: FocusEvent) => {
      const held = field.current;
      if (!held || held.element !== event.target) return;
      field.current = null;
      // Every marker around the field, so a lesson may name the field or the group it is in. Read now: the field's window
      // may close.
      const anchors: string[] = [];
      for (let marked = held.element.closest("[data-help]"); marked; marked = marked.parentElement?.closest("[data-help]") ?? null) {
        anchors.push(marked.getAttribute("data-help")!);
      }
      // A box that checks itself when left marks itself wrong only after this event, so look once it has.
      setTimeout(() => {
        const finished = fieldFinished(held);
        if (!finished || finished.type !== "fill") return;
        for (const anchor of anchors) latest.current.dispatch({ ...finished, anchor });
      }, 0);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) latest.current.onEscape(event);
      if (event.key === "Enter" && field.current?.element === event.target && field.current.element.tagName === "INPUT") {
        // Left after the key has done its own work: a box in a form (the name on "Your page") submits with it first.
        const box = field.current.element;
        setTimeout(() => box.blur(), 0);
      }
    };
    document.addEventListener("click", click, true);
    document.addEventListener("focusin", focusIn, true);
    document.addEventListener("focusout", focusOut, true);
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("click", click, true);
      document.removeEventListener("focusin", focusIn, true);
      document.removeEventListener("focusout", focusOut, true);
      document.removeEventListener("keydown", key, true);
    };
  }, [active, item]);

  /** Closes the keyboard (a tap on the dimmed page, or the phone's own keyboard going away), which finishes the field. */
  return () => { if (field.current && document.activeElement === field.current.element) field.current.element.blur(); };
}
