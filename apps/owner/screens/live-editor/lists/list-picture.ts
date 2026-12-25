// Owns showing the open card in the still picture of its list: the row slid to it with its dot, the service card turned to
// its back (with the guest page's own flip), the question opened. The guest page's scripts are not in the picture, so this
// does what they would. Excludes drawing the picture (../picture/).
import type { ListView } from "./list-kinds";

export type Shown = { section: ListView; target: string; index: number | null; turned: boolean };

export function showCard(doc: Document, { section, target, index, turned }: Shown): void {
  const band = doc.querySelector(target);
  if (!band) return;
  if (section === "faq") {
    band.querySelectorAll(".faq-item").forEach((item, at) => {
      item.querySelector(".faq-q")?.setAttribute("aria-expanded", String(at === index));
      item.querySelector(".faq-track")?.toggleAttribute("data-open", at === index);
    });
    return;
  }
  const row = band.querySelector<HTMLElement>(".carousel");
  if (!row) return;
  const cards = [...row.children].filter((card) => !card.matches(".nextap-editor-add-card"));
  // Turned before anything is measured: a card drawn anew must not play the turn again on every letter typed.
  cards.forEach((card, at) => {
    const toggle = card.querySelector<HTMLInputElement>(".flip-toggle");
    if (toggle) toggle.checked = turned && at === index;
  });
  const dots = row.dataset.dots ? doc.getElementById(row.dataset.dots) : null;
  if (dots) {
    dots.replaceChildren(...(cards.length > 1 ? cards : []).map((_, at) => {
      const dot = doc.createElement("span");
      dot.className = at === (index ?? 0) ? "dot is-active" : "dot";
      return dot;
    }));
  }
  const card = cards[index ?? 0];
  if (!card || !doc.defaultView) return;
  const style = doc.defaultView.getComputedStyle(row);
  const from = card.getBoundingClientRect(), box = row.getBoundingClientRect();
  const delta = style.direction === "rtl" ? from.right - (box.right - parseFloat(style.paddingRight)) : from.left - (box.left + parseFloat(style.paddingLeft));
  row.scrollBy({ left: delta, behavior: "instant" });
}
