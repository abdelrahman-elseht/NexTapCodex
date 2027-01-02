// The Pages preview (screens/live-editor/preview-frame.tsx) is a same-origin iframe: finds the parts of it a lesson names
// by the markup its editor bridge already reads, and places them on the owner's screen. Listens and reads only; the page
// guests get is never touched.
import { PREVIEW_PANELS, type PreviewPanel } from "../anchors";
import type { Box } from "./place";

export const EDIT_FRAME = 'iframe[data-testid="live-editor-preview"]';
export const CUSTOMER_FRAME = 'iframe[data-testid="live-editor-customer-preview"]';

/** The top and bottom (and sides) of what can be seen of a scrolling box, in the owner's screen pixels. */
export interface Visible { top: number; bottom: number; left: number; right: number }

/** The one table from a lesson's name to the preview's markup. The section toolbar is: name, Edit, up, down, hide; named
 *  without a button it is the whole bar. */
export function previewSelector(anchor: string): string {
  const [, name = "", part = ""] = anchor.split(".");
  if (name === "toolbar") return `.nextap-editor-toolbar:not([hidden])${part ? ` button:nth-of-type(${({ up: 2, down: 3, hide: 4 } as Record<string, number>)[part]})` : ""}`;
  if (name === "tab") return `.tab[data-index="${PREVIEW_PANELS.indexOf(part as PreviewPanel)}"]`;
  const section = `[data-edit-section="${name}"]`;
  return part === "add" ? `${section} [data-editor-action="add"]` : section;
}

/** Drawn, and not on a tab that is not open (the preview keeps those beside the screen). Scrolled out of view still
 *  counts. Some sections have no box of their own. */
function rendered(element: Element): boolean {
  if (element.closest("[hidden]")) return false;
  const tab = element.closest(".page")?.getBoundingClientRect();
  if (tab && (tab.right <= 1 || tab.left >= element.ownerDocument.defaultView!.innerWidth - 1)) return false;
  const box = element.getBoundingClientRect();
  const parts = box.width && box.height ? [element] : Array.from(element.children);
  return parts.some((part) => {
    const size = part.getBoundingClientRect();
    return size.width > 0 && size.height > 0 && (part as { checkVisibility?: (options: object) => boolean }).checkVisibility?.({ visibilityProperty: true }) !== false;
  });
}

export const previewParts = (doc: Document, anchor: string) => Array.from(doc.querySelectorAll<HTMLElement>(previewSelector(anchor))).filter(rendered);

/** A card waiting at the side of a carousel is slid into view. Only the lists inside the part's tab move: the tabs, side
 *  by side in a clipped row, stay where they are. */
export function slideIn(element: Element, behavior: ScrollBehavior) {
  const tab = element.closest(".page");
  for (let node = element.parentElement; node && node !== tab; node = node.parentElement) {
    if (node.scrollWidth <= node.clientWidth + 1 || !/(auto|scroll)/.test(element.ownerDocument.defaultView!.getComputedStyle(node).overflowX)) continue;
    const at = element.getBoundingClientRect();
    const list = node.getBoundingClientRect();
    const left = at.left < list.left ? at.left - list.left : at.right > list.right ? at.right - list.right : 0;
    if (left) node.scrollBy({ left, behavior });
  }
}

/** The buttons of the part pressed last lie over the tabs on a phone: a tab under them cannot be pressed. */
function underToolbar(doc: Document, tab: string): boolean {
  const bar = previewParts(doc, "page.toolbar")[0]?.getBoundingClientRect();
  const box = previewParts(doc, tab)[0]?.getBoundingClientRect();
  return Boolean(bar && box && box.top < bar.bottom && box.bottom > bar.top && box.left < bar.right && box.right > bar.left);
}

/** Every part that can be named now. */
export function previewPresent(doc: Document): string[] {
  const names = new Set<string>();
  for (const section of Array.from(doc.querySelectorAll<HTMLElement>("[data-edit-section]"))) {
    if (!rendered(section)) continue;
    const id = section.getAttribute("data-edit-section")!;
    names.add(`page.${id}`);
    if (Array.from(section.querySelectorAll('[data-editor-action="add"]')).some(rendered)) names.add(`page.${id}.add`);
  }
  for (const rest of ["toolbar", "toolbar.up", "toolbar.down", "toolbar.hide", ...PREVIEW_PANELS.map((panel) => `tab.${panel}`)]) {
    if (previewParts(doc, `page.${rest}`).length && !(rest.startsWith("tab.") && underToolbar(doc, `page.${rest}`))) names.add(`page.${rest}`);
  }
  return [...names];
}

function union(boxes: readonly Box[]): Box {
  const top = Math.min(...boxes.map((box) => box.top));
  const left = Math.min(...boxes.map((box) => box.left));
  return {
    top, left,
    width: Math.max(...boxes.map((box) => box.left + box.width)) - left,
    height: Math.max(...boxes.map((box) => box.top + box.height)) - top,
  };
}

/** A section's own box, or the box around its children where it has none. */
function boxOf(element: Element): Box {
  const own = element.getBoundingClientRect();
  if (own.width && own.height) return { top: own.top, left: own.left, width: own.width, height: own.height };
  const parts = Array.from(element.children, (child) => child.getBoundingClientRect()).filter((box) => box.width && box.height);
  return parts.length ? union(parts) : { top: own.top, left: own.left, width: 0, height: 0 };
}

/** The bridge puts a section's Edit pill on its top corner, inside or just above it; the pills are not in the section. */
function pillsOf(doc: Document, box: Box): Element[] {
  return Array.from(doc.querySelectorAll(".nextap-editor-pill:not([hidden])")).filter((pill) => {
    const at = pill.getBoundingClientRect();
    return at.width > 0 && at.top >= box.top - at.height - 10 && at.top <= box.top + 10
      && at.left >= box.left - 4 && at.right <= box.left + box.width + 4;
  });
}

/** A section's pills. An add card has none of its own: those beside it belong to sections. */
const ownPills = (doc: Document, element: Element) => (element.matches?.('[data-editor-action="add"]') ? [] : pillsOf(doc, boxOf(element)));

/** The part and its pill, in the preview's own pixels. */
export function partBox(doc: Document, element: Element): Box {
  const box = boxOf(element);
  return union([box, ...ownPills(doc, element).map((pill) => pill.getBoundingClientRect())]);
}

/** The bridge's button for a section, where it drew one. */
export const pillOf = (doc: Document, element: Element) => ownPills(doc, element)[0] as HTMLElement | undefined;

/** Whether a tap inside the preview landed on the named part or on its pill. */
export const tappedPart = (doc: Document, anchor: string, target: Node) =>
  previewParts(doc, anchor).some((part) => part.contains(target) || ownPills(doc, part).some((pill) => pill.contains(target)));

export const onScreen = (origin: { top: number; left: number }, box: Box, scale = 1): Box => ({
  top: origin.top + box.top * scale, left: origin.left + box.left * scale, width: box.width * scale, height: box.height * scale,
});

/** The lit box: only what can be seen of the control, so no hole opens over the owner app around its scrolling box.
 *  A control scrolled right out of it gets a place far off the screen, and the bubble waits at that edge. */
export function litBox(full: Box, visible: Visible): Box {
  const top = Math.max(full.top, visible.top);
  const bottom = Math.min(full.top + full.height, visible.bottom);
  const left = Math.max(full.left, visible.left);
  const right = Math.min(full.left + full.width, visible.right);
  if (bottom > top && right > left) return { top, left, width: right - left, height: bottom - top };
  return { top: full.top + full.height <= visible.top ? -1000 : visible.bottom + 1000, left: visible.left, width: 1, height: 0 };
}

/** The frame on the owner's screen, and how its pixels scale. */
export function frameRect(frame: HTMLIFrameElement) {
  const box = frame.getBoundingClientRect();
  return { box, scale: box.width / (frame.contentWindow?.innerWidth || box.width || 1) };
}

/** What the preview shows: its frame, less its bottom navigation for anything that is not in it (nor in the part's
 *  toolbar, which covers that navigation). */
export function frameVisible(frame: HTMLIFrameElement, element: Element): Visible {
  const { box, scale } = frameRect(frame);
  const tabs = element.closest(".tabbar, .nextap-editor-toolbar") ? null : frame.contentDocument?.querySelector(".tabbar")?.getBoundingClientRect();
  return { top: box.top, left: box.left, right: box.right, bottom: tabs?.height ? Math.min(box.bottom, box.top + tabs.top * scale) : box.bottom };
}

/** The preview as the owner has it: Customer view, still loading (the bridge has not run, or the tab just tapped has not
 *  slid into place), or ready on one of its tabs. */
export function readPreview(root: ParentNode, shown: (element: Element) => boolean) {
  const frame = root.querySelector?.<HTMLIFrameElement>(EDIT_FRAME);
  if (!frame) return null;
  const customer = root.querySelector(CUSTOMER_FRAME);
  if (customer && shown(customer)) return { frame, doc: null, state: "customer" as const };
  // Kept loaded behind the Pages lists, out of sight: nothing in it can be pointed at.
  if (!shown(frame)) return null;
  const doc = frame.contentDocument;
  if (!doc || doc.readyState !== "complete" || !doc.querySelector(".nextap-editor-toolbar")) return { frame, doc: null, state: "loading" as const };
  const tab = Number(doc.querySelector(".tab[aria-current=page]")?.getAttribute("data-index") ?? 0);
  const page = doc.querySelectorAll(".page")[tab];
  if (page && Math.abs(page.getBoundingClientRect().left - page.parentElement!.getBoundingClientRect().left) > 1) {
    return { frame, doc: null, state: "loading" as const };
  }
  return { frame, doc, state: "ready" as const, panel: PREVIEW_PANELS[tab] ?? "home" };
}

/** The preview's tabs and the bridge's own buttons, which it places by restyling them. */
const MOVES = ".page, .stage, .nextap-editor-pill, .nextap-editor-toolbar";

/** Follows one frame across its reloads. Listens on its window, ahead of the bridge, which stops taps at the document. */
export function watchFrame(frame: HTMLIFrameElement, on: {
  changed: () => void; click: (target: Element) => void; key: (event: KeyboardEvent) => void; lit: () => Element | null;
}): () => void {
  let detach = () => {};
  const click = (event: Event) => { on.click(event.target as Element); on.changed(); };
  const key = (event: Event) => on.key(event as KeyboardEvent);
  const events = ["scroll", "resize", "transitionend", "animationend"];
  const attach = () => {
    detach();
    detach = () => {};
    const view = frame.contentWindow;
    const doc = frame.contentDocument;
    if (!view || !doc?.documentElement) return;
    // The page's own moving decorations restyle themselves all the time; only a restyle that can move a part counts.
    const changes = new MutationObserver((records) => {
      const lit = on.lit();
      if (records.some(({ type, attributeName, target }) => type !== "attributes" || attributeName !== "style"
        || (target as Element).matches(MOVES) || (lit !== null && target.contains(lit)))) on.changed();
    });
    changes.observe(doc.documentElement, { childList: true, subtree: true, attributes: true });
    events.forEach((name) => view.addEventListener(name, on.changed, { capture: true, passive: true }));
    view.addEventListener("click", click, true);
    view.addEventListener("keydown", key, true);
    detach = () => {
      changes.disconnect();
      events.forEach((name) => view.removeEventListener(name, on.changed, { capture: true }));
      view.removeEventListener("click", click, true);
      view.removeEventListener("keydown", key, true);
    };
  };
  const loaded = () => { attach(); on.changed(); };
  frame.addEventListener("load", loaded);
  attach();
  return () => { frame.removeEventListener("load", loaded); detach(); };
}
