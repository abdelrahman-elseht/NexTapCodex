// Owns the picture on the "times" screen: the head of the guest page's own item window (name, price, the "Ready in" line),
// filled with one item and cut out of the drawn page. Excludes drawing the page (part-picture.tsx) and the times.
import { useCallback } from "react";
import type { CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";
import { currencyLabel, pageCurrency } from "@/apps/owner/screens/live-editor/editors/currency";
import { isPrepFact, prepFact } from "@/workers/phase1-foundation/src/domain/prep-time";
import { useSetup } from "../step";
import { say } from "./menu-model";
import { isolate, PartPicture, usePageDrawing } from "./part-picture";

export function TimesPicture({ item, minutes }: { item: CatalogProduct; minutes: number }) {
  const { model, businessId, pageId, locale } = useSetup();
  const { html, failed } = usePageDrawing({ model, businessId, pageId, viewer: locale });
  const name = say(item.title, locale);
  const price = item.priceMinor === null || !item.priceVisible ? "" : (item.priceMinor / 100).toFixed(2);
  const currency = currencyLabel(pageCurrency(model), locale);
  const ready = prepFact(minutes);
  // the window's one row of words: "Ready in" first, then the item's other facts and tags, as the page writes it
  const words = [
    `${ready.label[locale]} ${ready.value[locale]}`,
    ...(item.details?.facts ?? []).filter((fact) => !isPrepFact(fact)).map((fact) => `${say(fact.label, locale)} ${say(fact.value, locale)}`),
    ...(item.details?.tags ?? []).map((tag) => say(tag, locale)),
  ].join("\n");

  const prepare = useCallback((doc: Document) => {
    const sheet = doc.getElementById("item-sheet");
    const title = doc.getElementById("sheet-name");
    const cost = doc.getElementById("sheet-price");
    const details = doc.getElementById("sheet-details");
    if (!sheet || !title || !cost || !details) return null;
    doc.getElementById("preloader")?.remove();
    doc.documentElement.removeAttribute("data-loading");
    sheet.setAttribute("open", "");
    const span = (className: string, text: string) => {
      const node = doc.createElement("span");
      node.className = className;
      node.dir = "auto";
      node.textContent = text;
      return node;
    };
    title.dir = "auto";
    title.textContent = name;
    cost.replaceChildren();
    if (price) {
      const amount = span("", `${price} `);
      amount.appendChild(span("cur", currency));
      cost.appendChild(amount);
    }
    const row = doc.createElement("div");
    row.className = "sheet-tags";
    for (const word of words.split("\n")) row.appendChild(span("sheet-tag", word));
    details.replaceChildren(row);
    const description = doc.getElementById("sheet-desc");
    if (description) description.textContent = "";
    const head = isolate(doc, "#item-sheet .sheet-info");
    // the window's round corners belong to the window: the cut-out is squared, and its place rounds it
    // and everything behind it takes its colour, so no line of the page shows at an edge when the picture is scaled
    const paper = doc.defaultView?.getComputedStyle(sheet.querySelector(".sheet") ?? sheet).backgroundColor ?? "";
    for (let node: HTMLElement | null = head; node; node = node.parentElement) {
      node.style.setProperty("border-radius", "0", "important");
      node.style.setProperty("background", paper, "important");
    }
    head?.style.setProperty("margin", "0", "important");
    head?.style.setProperty("padding", "10px 18px", "important");
    return head;
  }, [name, price, currency, words]);

  if (failed || !html) return null;
  return <PartPicture html={html} prepare={prepare} ratio={0.24} label={`${name}, ${words.split("\n")[0]}`} />;
}
