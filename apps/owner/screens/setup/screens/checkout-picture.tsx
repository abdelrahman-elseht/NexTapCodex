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
  en: { total: "Total", name: "Name", nameHint: "Your name", number: "WhatsApp", optional: "(optional)" },
  ar: { total: "الإجمالي", name: "الاسم", nameHint: "اسمك", number: "واتساب", optional: "(اختياري)" },
};

const row = (label: string, value: string, note = "") =>
  `<div class="cart-sum-row"><span>${esc(label)}${note ? ` <small>${esc(note)}</small>` : ""}</span><span class="cart-sum-price"><bdi>${esc(value)}</bdi></span></div>`;

/** The bill as the guest's cart draws it (public site cart.js `itemHTML` and `summaryHTML`), without its photos and its button. */
export function summaryMarkup(summary: Summary, locale: "en" | "ar"): string {
  const t = WORDS[locale];
  const lines = (summary.lines ?? []).map((line) => `<div class="cart-item"><div class="cart-item-info"><div class="cart-line"><p class="cart-name">${esc(line.name)} <small>×${line.qty}</small></p><p class="cart-price"><bdi>${esc(line.value)}</bdi></p></div></div></div>`).join("");
  return `${lines}<div class="cart-sum-lines">${summary.rows.map((item) => row(item.label, item.value, item.note)).join("")}</div><div class="bill-stub"><div class="cart-sum-total"><span class="cart-label">${t.total}</span><span><bdi>${esc(summary.total)}</bdi></span></div></div>`;
}

/** One dotted line to write on, as the bill's details are. */
const field = (label: string, attributes: string, hint: string, more = "") =>
  `<div class="bill-line"><label class="cart-label">${label}</label><div class="cart-detail-text"><input class="cart-value cart-input" readonly ${attributes} placeholder="${hint}">${more}</div></div>`;

/** The name and the optional number at checkout (cart.js and phone.js), with the stamp card's words under the number. */
export function detailsMarkup(line: string, locale: "en" | "ar"): string {
  const t = WORDS[locale];
  return `<div class="bill-in"><div class="bill-ask">${field(t.name, "", t.nameHint)}${field(t.number, 'type="tel"', `01x xxxx xxxx ${t.optional}`, line ? `<p class="pay-note">${esc(line)}</p>` : "")}</div></div>`;
}

/** The bill starts at the paper's torn edge (site.css `.bill::before`); the name and number boxes are a piece of its middle. */
const TORN_PAPER = "conic-gradient(from 135deg at 50% 0, var(--paper) 90deg, transparent 0) 50% 0 / 10px 6px repeat-x, linear-gradient(var(--paper), var(--paper)) 0 6px no-repeat";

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
  const kept = isolate(doc, `#${target}`), torn = target === "cart-summary";
  if (kept) {
    // on the page these two have no box of their own (their parts are laid out in the bill): here the piece is the bill's own paper
    for (const [name, value] of [["display", "block"], ["margin", "0"], ["padding", torn ? "8px 16px 0" : "0 16px"], ["background", torn ? TORN_PAPER : "var(--paper)"], ["color", "var(--primary)"]] as const) kept.style.setProperty(name, value, "important");
    // the site's screen is a fixed stage of the phone's size: around this one piece it is a plain page, in the piece's
    // own colour so a rounded edge never shows another one
    for (let node = kept.parentElement; node && node !== doc.body; node = node.parentElement) {
      for (const [name, value] of [["position", "static"], ["display", "block"], ["overflow", "visible"], ["background", "transparent"]] as const) node.style.setProperty(name, value, "important");
    }
    if (torn) { for (const node of [doc.documentElement, doc.body]) node.style.setProperty("background", "transparent", "important"); return kept; }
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
  return <PartPicture html={quiet} prepare={prepare} ratio={ratio} label={label} cut={target === "cart-summary"} />;
}
