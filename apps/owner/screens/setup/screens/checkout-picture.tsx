// Owns the pieces of the guest's checkout shown on the "offers" and "stamps" screens: the owner's own page drawn in the
// browser (part-picture.tsx), its cart filled in here with the example the screen gives, and cut to the bill or to the name
// and number boxes. Nothing is saved, sent or priced on the Worker. When it cannot be drawn here the screen's `fallback`
// shows. Excludes the example's numbers (offers-model.ts) and the words under the number (stamps-model.ts).
import { useCallback, useMemo, type ReactNode } from "react";
import { useSetup } from "../step";
import { isolate, PartPicture, usePageDrawing } from "./part-picture";

export type SummaryRow = { label: string; value: string; note?: string | undefined };
export type Summary = {
  /** The items of the order; left out, the bill starts at the offers. */
  lines?: Array<{ name: string; qty: number; value: string }> | undefined;
  rows: SummaryRow[];
  total: string;
};

const esc = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const WORDS = {
  en: { summary: "Order Summary", total: "Total", name: "Your name", nameHint: "Your name", number: "WhatsApp number", optional: "(optional)" },
  ar: { summary: "ملخص الطلب", total: "الإجمالي", name: "اسمك", nameHint: "الاسم على الطلب", number: "رقم واتساب", optional: "(اختياري)" },
};

const row = (label: string, value: string, note = "") =>
  `<div class="cart-sum-row"><span>${esc(label)}${note ? ` <small>${esc(note)}</small>` : ""}</span><span class="cart-sum-price"><bdi>${esc(value)}</bdi></span></div>`;

/** The bill as the guest's cart draws it (public site cart.js `summaryHTML`), without its button. */
export function summaryMarkup(summary: Summary, locale: "en" | "ar"): string {
  const t = WORDS[locale];
  const lines = summary.lines?.length
    ? `<p class="cart-card-title">${t.summary}</p><div class="cart-sum-lines"><div class="cart-sum-group">${summary.lines.map((line) => row(line.name, line.value, `×${line.qty}`)).join("")}</div>`
    : `<div class="cart-sum-lines">`;
  return `${lines}<div class="cart-sum-deals">${summary.rows.map((item) => row(item.label, item.value, item.note)).join("")}</div><div class="cart-sum-total"><span>${t.total}</span><span><bdi>${esc(summary.total)}</bdi></span></div></div>`;
}

const box = (icon: string, inner: string) =>
  `<div class="cart-box cart-box-soft"><div class="cart-box-left"><svg class="ico ico-${icon}" aria-hidden="true"><use href="#site-icon-${icon}"/></svg><div class="cart-detail-text">${inner}</div></div></div>`;

/** The name and the optional number at checkout (cart.js and phone.js), with the stamp card's words under the number. */
export function detailsMarkup(line: string, locale: "en" | "ar"): string {
  const t = WORDS[locale];
  const name = box("user", `<label class="cart-label">${t.name}</label><input class="cart-value cart-input" readonly placeholder="${t.nameHint}">`);
  const number = box("call", `<label class="cart-label">${t.number} <span class="cart-small">${t.optional}</span></label><input class="cart-value cart-input" type="tel" readonly placeholder="01x xxxx xxxx">${line ? `<p class="pay-note">${esc(line)}</p>` : ""}`);
  return `<section class="cart-card">${name}${number}</section>`;
}

/** Puts `markup` in the drawn page's cart and keeps only that. */
export function fillCart(doc: Document, target: "cart-summary" | "cart-details", markup: string): HTMLElement | null {
  const element = doc.getElementById(target);
  if (!element) return null;
  element.innerHTML = markup;
  element.hidden = false;
  const page = doc.getElementById("page-cart");
  // a page that is not shown is not laid out either (site styles): this one is
  if (page) for (const [name, value] of [["visibility", "visible"], ["opacity", "1"], ["content-visibility", "visible"], ["contain", "none"]] as const) page.style.setProperty(name, value, "important");
  element.closest(".cart-page")?.classList.remove("cart-is-empty");
  const kept = isolate(doc, `#${target}`);
  if (kept) {
    kept.style.setProperty("margin", "0", "important");
    // the site's screen is a fixed stage of the phone's size: around this one piece it is a plain page, in the piece's
    // own colour so a rounded edge never shows another one
    for (let node = kept.parentElement; node && node !== doc.body; node = node.parentElement) {
      for (const [name, value] of [["position", "static"], ["display", "block"], ["overflow", "visible"], ["background", "transparent"]] as const) node.style.setProperty(name, value, "important");
    }
    const colour = doc.defaultView?.getComputedStyle(kept).backgroundColor;
    if (colour) for (const node of [doc.documentElement, doc.body]) node.style.setProperty("background", colour, "important");
  }
  return kept;
}

export function CheckoutPicture({ target, markup, ratio, label, fallback }: {
  target: "cart-summary" | "cart-details"; markup: string; /** Height over width, to hold its place while it is drawn. */ ratio: number; label: string; fallback?: ReactNode;
}) {
  const { businessId, pageId, locale, model } = useSetup();
  const { html, failed } = usePageDrawing({ model, businessId, pageId, viewer: locale });
  // without its scripts: the page's cart would redraw itself over the example, and nothing here needs to run
  const quiet = useMemo(() => (html ? html.replace(/<script\b[\s\S]*?<\/script>/gi, "") : null), [html]);
  const prepare = useCallback((doc: Document) => fillCart(doc, target, markup), [target, markup]);
  if (failed) return <>{fallback}</>;
  return <PartPicture html={quiet} prepare={prepare} ratio={ratio} label={label} />;
}
