// Owns turning a drawn guest page (onboarding/browser-preview.ts) into the still picture of its top: the header and the
// hero, with no intro, no window and no script but the one that writes "Open now" from the hours. The guest page itself
// is not changed. Excludes the frame that shows it (top-picture.tsx).

const KEEP_SCRIPT = /open-status/;

/** The drawn page cut after its hero, or null when it has no hero (the style drew something else). */
export function pictureDocument(html: string): Document | null {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const hero = doc.querySelector(".site-hero");
  if (!hero) return null;
  doc.querySelector("#preloader")?.remove();
  doc.documentElement.removeAttribute("data-loading");
  for (const script of doc.querySelectorAll("script")) if (!KEEP_SCRIPT.test(script.getAttribute("src") ?? "")) script.remove();
  // Everything after the hero goes, but the hours script and the icons' drawings, which the hero's lines point to.
  for (let node: Element = hero; node !== doc.body && node.parentElement; node = node.parentElement) {
    for (let after = node.nextElementSibling; after;) {
      const next: Element | null = after.nextElementSibling;
      if (after.tagName !== "SCRIPT" && !after.querySelector("symbol")) after.remove();
      after = next;
    }
  }
  const still = doc.createElement("style");
  still.textContent = "html{overflow:hidden;scrollbar-width:none}body{margin:0;pointer-events:none}";
  doc.head.appendChild(still);
  return doc;
}

export const pictureHtml = (doc: Document): string => `<!doctype html>${doc.documentElement.outerHTML}`;

/** Puts the newly drawn header and hero into the picture on screen, so it changes without loading again. The status line
 *  keeps what the hours script wrote (nothing on this screen changes the hours). */
export function updatePicture(shown: Document, next: Document): void {
  const status = shown.querySelector(".site-hero [data-hours]")?.innerHTML;
  for (const selector of [".site-head", ".site-hero"]) {
    const from = next.querySelector(selector), to = shown.querySelector(selector);
    if (from && to) to.replaceWith(shown.importNode(from, true));
  }
  const line = shown.querySelector(".site-hero [data-hours]");
  if (line && status !== undefined) line.innerHTML = status;
}

export type PicturePart = "cover" | "logo" | "name" | "location" | "rating";

/** Where each part the owner can press sits in the picture; `cover` is the whole top and lies under the others. */
export const PICTURE_PARTS: ReadonlyArray<readonly [PicturePart, string]> = [
  ["cover", ".site-hero"], ["logo", ".site-hero-logo"], ["name", ".site-hero-name"],
  ["location", ".site-hero-meta .site-hero-row:has(p:not([data-hours])):not(.site-hero-rating)"], ["rating", ".site-hero-rating"],
];
