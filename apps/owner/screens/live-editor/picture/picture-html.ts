// Owns turning a drawn guest page (onboarding/browser-preview.ts) into the still picture of one part of it: its top or one
// band, with no intro, no window and no script but the one that writes "Open now" from the hours. The guest page itself
// is not changed. Excludes the frame that shows it (page-picture.tsx).

import { PAGE_PARTS } from "./page-parts";

const KEEP_SCRIPT = /open-status/;

export type PictureCut = {
  /** The part shown, such as the hero. */
  target: string;
  /** Keep the page's top bar over it; only the top of the page has one above it. */
  head: boolean;
  /** Changes the cut part before it is shown, such as a dashed place where nothing is written yet. */
  adjust?: (doc: Document) => void;
  /** The page's own template the part is filled from, which its scripts would do: the footer. */
  template?: string;
};

export const TOP_CUT: PictureCut = { target: PAGE_PARTS.hero, head: true };
export const GALLERY_CUT: PictureCut = { target: PAGE_PARTS.gallery, head: false };
export const FOOTER_CUT: PictureCut = { target: PAGE_PARTS.footer, head: false, template: PAGE_PARTS.footerTemplate };

/** What the part needs from elsewhere in the page: scripts, styles and the icons' drawings its lines point to. */
const NEEDED = "symbol, style, link, linearGradient";

/** Removes the siblings on one side of the path to the part, keeping what the part needs. */
function removeBeside(doc: Document, part: Element, side: "previousElementSibling" | "nextElementSibling", keep: (element: Element) => boolean) {
  for (let node: Element = part; node !== doc.body && node.parentElement; node = node.parentElement) {
    for (let other = node[side]; other;) {
      const next: Element | null = other[side];
      if (!other.matches("script, style, link") && !other.querySelector(NEEDED) && !keep(other)) other.remove();
      other = next;
    }
  }
}

/** The drawn page cut to one part, or null when it has no such part (no photos yet, or the style drew something else). */
export function pictureDocument(html: string, cut: PictureCut): Document | null {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const part = doc.querySelector(cut.target);
  if (!part) return null;
  const filling = cut.template ? doc.querySelector<HTMLTemplateElement>(cut.template) : null;
  if (filling) part.replaceChildren(doc.importNode(filling.content, true));
  doc.querySelector("#preloader")?.remove();
  // Drawn with examples (an empty list): the editor's own "+ Add" cards are not part of the picture.
  for (const card of doc.querySelectorAll(".nextap-editor-add-card")) card.remove();
  doc.documentElement.removeAttribute("data-loading");
  for (const script of doc.querySelectorAll("script")) if (!KEEP_SCRIPT.test(script.getAttribute("src") ?? "")) script.remove();
  removeBeside(doc, part, "nextElementSibling", () => false);
  removeBeside(doc, part, "previousElementSibling", (element) => cut.head && (element.matches(".site-head") || Boolean(element.querySelector(".site-head"))));
  const still = doc.createElement("style");
  still.textContent = "html{overflow:hidden;scrollbar-width:none}body{margin:0;pointer-events:none}";
  doc.head.appendChild(still);
  cut.adjust?.(doc);
  return doc;
}

export const pictureHtml = (doc: Document): string => `<!doctype html>${doc.documentElement.outerHTML}`;

/** Puts the newly drawn part into the picture on screen, so it changes without loading again. The status line keeps what
 *  the hours script wrote (nothing on these screens changes the hours). */
export function updatePicture(shown: Document, next: Document, cut: PictureCut): void {
  const was = shown.querySelector(".site-hero [data-hours]"), status = was?.innerHTML;
  for (const selector of cut.head ? [".site-head", cut.target] : [cut.target]) {
    const from = next.querySelector(selector), to = shown.querySelector(selector);
    if (from && to) to.replaceWith(shown.importNode(from, true));
  }
  const line = shown.querySelector(".site-hero [data-hours]");
  if (line && was && status !== undefined) { line.innerHTML = status; line.className = was.className; }
}
