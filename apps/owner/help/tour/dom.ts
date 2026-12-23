// Finds markers on the page and reads what the engine needs from them. Reads only.
import type { World } from "./engine";

/** Everything Help draws sits under this element, so it never counts its own buttons or the page's dialogs as its own. */
export const HELP_ROOT = "data-help-root";

/** Rendered and not parked outside the screen sideways (a collapsed side menu). Scrolled up or down still counts. */
export function isShown(element: Element, viewportWidth: number): boolean {
  if ((element as { checkVisibility?: (options?: object) => boolean }).checkVisibility?.({ visibilityProperty: true }) === false) return false;
  const box = element.getBoundingClientRect();
  return box.width > 0 && box.height > 0 && box.right > 0 && box.left < viewportWidth;
}

const itemOf = (element: Element) => element.closest("[data-help-item]")?.getAttribute("data-help-item") ?? null;

/** The visible element carrying the marker, preferring the one inside the product the owner opened last. */
export function findAnchor(root: ParentNode, anchor: string, item: string | null, viewportWidth: number): HTMLElement | null {
  const shown = Array.from(root.querySelectorAll<HTMLElement>(`[data-help="${anchor}"]`)).filter((element) => isShown(element, viewportWidth));
  return (item ? shown.find((element) => itemOf(element) === item) : undefined) ?? shown[0] ?? null;
}

export function readWorld(root: ParentNode, screen: string, item: string | null, viewportWidth: number): World {
  const present = new Set<string>();
  for (const element of Array.from(root.querySelectorAll("[data-help]"))) {
    const anchor = element.getAttribute("data-help")!;
    if (!present.has(anchor) && isShown(element, viewportWidth)) present.add(anchor);
  }
  const states: Record<string, string> = {};
  let opened = item;
  for (const anchor of present) {
    const element = findAnchor(root, anchor, item, viewportWidth)!;
    const state = element.getAttribute("data-help-state");
    if (state) states[anchor] = state;
    // The product whose price is on screen is the one being worked on.
    if (anchor === "catalog.product.price") opened = itemOf(element) ?? opened;
  }
  return { screen, present: [...present].sort(), states, item: opened };
}

/** The page's top dialog or sheet (the latest one in the document), if any is open. */
export function topDialog(root: ParentNode, viewportWidth: number): Element | null {
  return Array.from(root.querySelectorAll('[role="dialog"], [role="alertdialog"]'))
    .filter((dialog) => !dialog.closest(`[${HELP_ROOT}]`) && isShown(dialog, viewportWidth)).pop() ?? null;
}
