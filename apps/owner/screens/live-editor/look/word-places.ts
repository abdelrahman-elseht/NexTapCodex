// Owns where each renamable word sits in the drawn guest page, and showing it in the words picture: opening the right tab
// or window, writing the words being typed, marking the one being changed and scrolling to it. The guest page is not
// changed; this works on the picture's copy. Excludes drawing the page (words-picture.tsx).
import type { LabelId } from "@/workers/phase1-foundation/src/domain/profile-labels";
import { WORDS, type WordTab } from "./words-list";

const title = (section: string) => `[data-edit-section="${section}"] h2`;

export const WORD_PLACES: Record<LabelId, string> = {
  addContact: ".contacts-btn span",
  bookNow: ".flip-cta span",
  call: 'a.qa[href^="tel:"] .qa-label',
  whatsapp: 'a.qa[href*="wa.me"] .qa-label, a.qa[href*="whatsapp"] .qa-label',
  directions: "a.qa:has(.qa-directions) .qa-label",
  reviews: 'a.qa:not([href^="tel:"], [href*="wa.me"], [href*="whatsapp"], #wifi-qa, :has(.qa-directions)) .qa-label',
  wifi: "#wifi-qa .qa-label",
  getWifi: "#wifi-get",
  servicesTitle: title("services"),
  topPicksTitle: title("top-picks"),
  reviewsTitle: title("reviews"),
  galleryTitle: title("gallery"),
  socialTitle: title("social-links"),
  hoursTitle: title("opening-hours"),
  locationsTitle: title("branches"),
  faqTitle: title("faq"),
  paymentsTitle: title("payment-options"),
  footerWord: ".footer-word text",
  menuTitle: "#page-catalog .hero-title",
  offersTitle: "#page-catalog .offers-head h2",
  categoriesTitle: "#page-catalog .categories .section-title",
  getOffer: ".offer-cta",
  addToCart: "#add-cart",
  seeMore: ".see-more[aria-expanded='false'] .see-more-label",
  seeLess: ".see-more[aria-expanded='true'] .see-more-label",
  browseMenu: "#page-cart [data-browse]",
  confirm: "#page-cart .cart-confirm:not(.cart-browse)",
  confirmWhatsapp: "#page-cart .cart-confirm:not(.cart-browse)",
  orderTogether: "#page-cart .cart-group",
};

export const TAB_INDEX: Record<WordTab, string> = { buttons: "0", titles: "0", menu: "1", cart: "2" };

/** A window or a state the word needs before it is on screen; the picture loads afresh for each. */
export type Stage = "page" | "wifi" | "item" | "less";
export const stageOf = (word: LabelId | null): Stage => (word === "getWifi" ? "wifi" : word === "addToCart" ? "item" : word === "seeLess" ? "less" : "page");

const MARK = "data-nx-word";
export const MARK_STYLE = `[${MARK}]{outline:3px solid #111!important;outline-offset:4px;box-shadow:0 0 0 7px #fff!important}[class*="nextap-editor-add"]{display:none!important}html{scrollbar-width:none}::-webkit-scrollbar{display:none}`;

/** Writes `text` into the word's last text node, keeping the icon beside it. */
function write(element: Element, text: string) {
  const nodes = [...element.childNodes].filter((node) => node.nodeType === 3 && node.textContent?.trim());
  const last = nodes.at(-1);
  if (last) { if (last.textContent !== text) last.textContent = text; }
  else if (!element.children.length) element.textContent = text;
}

function scroller(element: Element): Element {
  const view = element.ownerDocument.defaultView!;
  for (let node = element.parentElement; node && node !== element.ownerDocument.body; node = node.parentElement) {
    if (node.scrollHeight > node.clientHeight + 1 && /auto|scroll/.test(view.getComputedStyle(node).overflowY)) return node;
  }
  return element.ownerDocument.scrollingElement ?? element.ownerDocument.documentElement;
}

/** Puts the element in the middle of the picture, scrolling only inside it. */
function show(element: Element) {
  const view = element.ownerDocument.defaultView!;
  const box = element.getBoundingClientRect();
  const by = box.top + box.height / 2 - view.innerHeight / 2;
  if (Math.abs(by) > 2) scroller(element).scrollBy({ top: by, behavior: "instant" });
}

/**
 * Sets the picture up for one tab and word. `texts` are the words to write; `drawn` what the page was drawn with, so a
 * service's own button words are left as they are. Returns false when the marked word is not in the page.
 */
export function arrangeWords(doc: Document, tab: WordTab, word: LabelId | null, texts: Partial<Record<LabelId, string>>, drawn: Partial<Record<LabelId, string>>): boolean {
  const stage = stageOf(word);
  const tabButton = doc.querySelector<HTMLElement>(`.tab[data-index="${TAB_INDEX[tab]}"]`);
  if (tabButton && !tabButton.matches(".active, [aria-selected='true'], [aria-current]")) tabButton.click();
  if (stage === "wifi" && !doc.body.hasAttribute("data-nx-stage")) doc.querySelector<HTMLElement>("#wifi-qa")?.click();
  if (stage === "item" && !doc.body.hasAttribute("data-nx-stage")) doc.querySelector<HTMLElement>("#page-catalog .product-info")?.click();
  if (stage === "less" && !doc.body.hasAttribute("data-nx-stage")) doc.querySelector<HTMLElement>("#page-catalog .see-more")?.click();
  if (stage !== "page") doc.body.setAttribute("data-nx-stage", stage);

  for (const [id, text] of Object.entries(texts) as Array<[LabelId, string]>) {
    // Confirm buttons share a place: only the one for the order type shown is written.
    if ((id === "confirm" || id === "confirmWhatsapp") && word !== id) continue;
    for (const element of doc.querySelectorAll(WORD_PLACES[id])) {
      if (id === "bookNow") {
        const was = element.getAttribute("data-nx-was") ?? element.textContent?.trim() ?? "";
        element.setAttribute("data-nx-was", was);
        if (was !== drawn.bookNow) continue;
      }
      write(element, text);
    }
  }

  for (const element of doc.querySelectorAll(`[${MARK}]`)) element.removeAttribute(MARK);
  const visible = (id: LabelId) => [...doc.querySelectorAll<HTMLElement>(WORD_PLACES[id])].find((element) => element.getBoundingClientRect().width > 0);
  if (!word) {
    // No word open: the picture shows where the tab's words start.
    const first = WORDS.filter((one) => one.tab === tab).map((one) => visible(one.id)).find(Boolean);
    if (first) show(first);
    return true;
  }
  if (word === "confirm" || word === "confirmWhatsapp") {
    const segment = doc.querySelectorAll<HTMLElement>("#page-cart .cart-seg")[word === "confirm" ? 0 : 1];
    segment?.click();
    for (const element of doc.querySelectorAll(WORD_PLACES[word])) write(element, texts[word] ?? "");
  }
  const found = visible(word);
  if (!found) return false;
  // A quick button cuts off whatever is drawn around its word, so the whole button is marked.
  const marked = found.closest("a.qa, button.qa") ?? found;
  marked.setAttribute(MARK, "");
  show(marked);
  return true;
}
