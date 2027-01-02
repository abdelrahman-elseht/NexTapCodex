// Finds markers on the page, and parts of the Pages preview, and reads what the engine needs from them. Reads only;
// `reveal` and `focusControl` scroll to a control and focus it.
import { WRONG_BOX, type World } from "./engine";
import { scrollDelta, type Area, type Box } from "./place";
import { frameRect, frameVisible, onScreen, partBox, pillOf, previewParts, previewPresent, readPreview, slideIn, type Visible } from "./preview";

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

/** The first box on screen the page marks wrong. `held`, the one found last time, stays while the owner is still in it,
 *  so the lesson does not move away at the first letter that clears the mark. */
export function wrongBox(root: ParentNode, held: HTMLElement | null, viewportWidth: number): HTMLElement | null {
  if (held?.isConnected && held.ownerDocument.activeElement === held) return held;
  return Array.from(root.querySelectorAll<HTMLElement>('[aria-invalid="true"]'))
    .find((box) => !box.closest(`[${HELP_ROOT}]`) && isShown(box, viewportWidth)) ?? null;
}

/** The box with its label and its own error line: the nearest ancestor that is its label, holds it, or holds the error. */
function fieldOf(box: HTMLElement): HTMLElement {
  for (let node: HTMLElement | null = box, up = 0; node && up < 3 && !node.matches('dialog, [role="dialog"]'); node = node.parentElement, up++) {
    if (node.tagName === "LABEL" || (box.id && node.querySelector(`label[for="${box.id}"]`)) || node.querySelector(':scope > [role="alert"]')) return node;
  }
  return box;
}

/** The control a step lights: a marker on the page, the wrong box, or a part of the preview with the frame it is in. */
export function locate(root: ParentNode, anchor: string, item: string | null, viewportWidth: number, wrong: HTMLElement | null = null): { element: HTMLElement; frame: HTMLIFrameElement | null } | null {
  if (anchor === WRONG_BOX) return wrong && { element: fieldOf(wrong), frame: null };
  if (!anchor.startsWith("page.")) {
    const found = findAnchor(root, anchor, item, viewportWidth);
    // A box marked wrong is lit with its error line, so the bubble never sits on what has to be read.
    return found && { element: found.getAttribute("aria-invalid") === "true" ? fieldOf(found) : found, frame: null };
  }
  const preview = readPreview(root, (frame) => isShown(frame, viewportWidth));
  const element = preview?.doc && previewParts(preview.doc, anchor)[0];
  return element ? { element, frame: preview.frame } : null;
}

/** The page open inside the route, by the mark on its "?" (TourButton in ui.tsx): the top one when two are. */
export const subPage = (root: ParentNode, viewportWidth: number): string | null =>
  Array.from(root.querySelectorAll("[data-help-sub]")).filter((button) => isShown(button, viewportWidth)).pop()?.getAttribute("data-help-sub") ?? null;

export function readWorld(root: ParentNode, screen: string, item: string | null, viewportWidth: number, wrong: HTMLElement | null = null): World {
  const present = new Set<string>();
  const items: Record<string, string[]> = {};
  const off: string[] = [];
  for (const element of Array.from(root.querySelectorAll("[data-help]"))) {
    const anchor = element.getAttribute("data-help")!;
    const id = element.getAttribute("data-help-item");
    if (id) (items[anchor] ??= []).push(id);
    if (element.matches?.(":disabled")) off.push(anchor);
    if (!present.has(anchor) && isShown(element, viewportWidth)) present.add(anchor);
  }
  const states: Record<string, string> = {};
  const labels: Record<string, string> = {};
  let opened = item;
  for (const anchor of present) {
    const element = findAnchor(root, anchor, item, viewportWidth)!;
    const state = element.getAttribute("data-help-state");
    if (state) states[anchor] = state;
    const label = state === "failed" && element.tagName === "BUTTON" ? element.textContent?.trim() : "";
    if (label) labels[anchor] = label;
    // The product whose price is on screen is the one being worked on.
    if (anchor === "catalog.product.price") opened = itemOf(element) ?? opened;
  }
  // An answer that outlives its button: the editor window's Done, told after the window closed.
  for (const element of Array.from(root.querySelectorAll("[data-help-report]"))) {
    states[element.getAttribute("data-help-report")!] = element.getAttribute("data-help-state") ?? "idle";
  }
  const sub = subPage(root, viewportWidth);
  const preview = readPreview(root, (frame) => isShown(frame, viewportWidth));
  if (preview?.doc) previewPresent(preview.doc).forEach((anchor) => present.add(anchor));
  return {
    screen, ...(sub ? { sub } : {}), present: [...present].sort(), states, item: opened, items, ...(off.length ? { off } : {}),
    ...(wrong ? { wrong: { number: /^(numeric|decimal)$/.test(wrong.getAttribute("inputmode") ?? "") || wrong.getAttribute("type") === "number" } } : {}),
    ...(Object.keys(labels).length ? { labels } : {}),
    ...(preview ? { preview: preview.state } : {}), ...(preview?.panel ? { panel: preview.panel } : {}),
  };
}

/** The page's top dialog, sheet or list of choices (the latest one in the document), if any is open. */
export function topDialog(root: ParentNode, viewportWidth: number): Element | null {
  return Array.from(root.querySelectorAll('[role="dialog"], [role="alertdialog"], dialog[open], [data-slot="select-content"], [data-slot="dropdown-menu-content"]'))
    .filter((dialog) => !dialog.closest(`[${HELP_ROOT}]`) && isShown(dialog, viewportWidth)).pop() ?? null;
}

const scrolls = (element: Element) => element.scrollHeight > element.clientHeight + 1
  && /auto|scroll/.test(element.ownerDocument.defaultView!.getComputedStyle(element).overflowY);

/** The nearest box that scrolls the control. A window on top is not scrolled by the page it happens to be written in. */
function scrollerOf(element: Element): Element | null {
  const { body, documentElement } = element.ownerDocument;
  for (let node = element.parentElement; node && node !== body && node !== documentElement; node = node.parentElement) {
    if (scrolls(node)) return node;
    if (node.matches('dialog, [role="dialog"]')) break;
  }
  return null;
}

/** Where the control is on the owner's screen, and what can be seen of the box that holds it (a preview or a window). */
export function placeOf(element: Element, frame: HTMLIFrameElement | null): { full: Box; visible: Visible | null; scale: number } {
  if (frame) {
    const { box, scale } = frameRect(frame);
    return { full: onScreen(box, partBox(element.ownerDocument, element), scale), visible: frameVisible(frame, element), scale };
  }
  const rect = element.getBoundingClientRect();
  const scroller = element.closest("dialog, [role='dialog']") ? scrollerOf(element) : null;
  const visible = scroller ? scroller.getBoundingClientRect() : null;
  return { full: { top: rect.top, left: rect.left, width: rect.width, height: rect.height }, visible, scale: 1 };
}

/** The bars do not touch: a few pixels of page show between them. */
const BAR_GAP = 8;

/** Where the screen ends for a control on the page: above the owner app's own bars that rest at the bottom (Save and
 *  Publish, then the tabs), which would cover it. A bar the control is in does not count, nor one still in the page's flow. */
export function floorFor(element: Element, bottom: number): number {
  return ["[data-owner-bar]", "[data-pinned-bar]", "[data-editor-footer]", "[data-footer-bar]"].reduce((floor, bar) => {
    const box = Array.from(document.querySelectorAll(bar)).find((one) => !one.contains(element) && isShown(one, window.innerWidth))?.getBoundingClientRect();
    return box && box.top < floor && box.bottom >= floor - BAR_GAP ? box.top : floor;
  }, bottom);
}

const PILL_AIR = 10;

/** The box whose own bar, stuck to the bottom of the screen (the Wi-Fi screen's Done), holds the control. */
function stuckBox(element: Element): Element | null {
  const view = element.ownerDocument.defaultView!;
  if (element.closest("dialog, [role='dialog']")) return null;
  for (let node: Element | null = element; node; node = node.parentElement) {
    const style = view.getComputedStyle(node);
    if (style.position === "sticky" && style.bottom !== "auto") return node.parentElement;
  }
  return null;
}

/** Scrolls the control into view with room for the bubble: the preview, the window's own list, or the page. */
export function reveal(element: Element, frame: HTMLIFrameElement | null, bubbleHeight: number, area: Area, above: boolean) {
  // Inside the preview only its up-and-down list is scrolled (below): scrollIntoView would also slide its tabs sideways,
  // which it keeps side by side in a clipped row. The owner's page is brought to the preview itself.
  const behavior = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
  if (frame) {
    frame.scrollIntoView({ block: "nearest" });
    slideIn(element, behavior);
  } else element.scrollIntoView({ block: "nearest", inline: "nearest" });
  // Such a bar stays under the lesson's bar however little is scrolled: its box has to end above that bar.
  const stuck = frame ? null : stuckBox(element);
  if (stuck && element.getBoundingClientRect().bottom > area.bottom) {
    element.ownerDocument.defaultView!.scrollBy({ top: stuck.getBoundingClientRect().bottom - area.bottom, behavior });
    return;
  }
  const { full, visible, scale } = placeOf(element, frame);
  // Inside the preview a little air stays above the part: its bridge only draws the Edit pill where it fits whole.
  const within = visible ? { ...area, top: Math.max(area.top, visible.top + (frame ? PILL_AIR : 0)), bottom: Math.min(area.bottom, visible.bottom) } : area;
  const by = scrollDelta(full, bubbleHeight, within, above) / scale;
  if (!by) return;
  // With no list of its own to scroll that way, the control moves with its window: so does one whose list is already at
  // its end while the window is what hides it (Pages keeps the window scrolled a little after a long screen).
  const list = scrollerOf(element);
  const moves = list && (by < 0 ? list.scrollTop > 0 : list.scrollTop + list.clientHeight < list.scrollHeight - 1);
  (moves ? list : element.ownerDocument.defaultView!).scrollBy({ top: by, behavior });
}

/** Keyboard and screen reader focus on the control: the field inside a lit row, the Edit pill of a preview part. */
export function focusControl(element: HTMLElement, frame: HTMLIFrameElement | null) {
  const own = element.matches("a,button,input,select,textarea,summary,[tabindex]") ? element : null;
  frame?.focus({ preventScroll: true });
  // A section of the preview has buttons of its own (share, see more), so its pill comes first.
  const target = own ?? (frame ? pillOf(element.ownerDocument, element) : element.querySelector<HTMLElement>("input,select,textarea,button"));
  if (!target) element.setAttribute("tabindex", "-1");
  (target ?? element).focus({ preventScroll: true });
}
