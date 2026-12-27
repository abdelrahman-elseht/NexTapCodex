// Owns the picture on the "sections" screen: the guest page's "Browse categories" row in the page's own style, filled with
// the sections as they stand. The band is the page's own, drawn by its renderer; the chips are built as the page's script
// builds them (catalog.js), since a picture runs no script. Excludes the picture frame (live-editor/picture/).
import { useCallback } from "react";
import { PagePicture } from "@/apps/owner/screens/live-editor/picture/page-picture";
import type { PictureCut } from "@/apps/owner/screens/live-editor/picture/picture-html";
import type { CatalogCategory } from "@/apps/owner/screens/catalog/catalog-model";
import { useSetup } from "../step";

const CHIPS_CUT: PictureCut = {
  target: "section.categories",
  head: false,
  adjust: (doc) => {
    // the menu is a page of its own that the script opens; a picture shows it at once, without the rest
    for (let node = doc.querySelector<HTMLElement>("section.categories"); node && node !== doc.body; node = node.parentElement) {
      node.hidden = false;
      node.style.setProperty("display", node.matches("section") ? "flex" : "block", "important");
      node.style.setProperty("opacity", "1", "important");
      node.style.setProperty("visibility", "visible", "important");
      node.style.setProperty("transform", "none", "important");
      node.style.setProperty("position", "static", "important");
      if (!node.matches("section")) { node.style.setProperty("height", "auto", "important"); node.style.setProperty("min-height", "0", "important"); node.style.setProperty("padding", "0", "important"); }
    }
    doc.querySelector<HTMLElement>(".site-head")?.style.setProperty("display", "none");
    const band = doc.querySelector<HTMLElement>("section.categories");
    band?.style.setProperty("height", "auto", "important");
  },
};

export type Chip = { id: string; label: string; image: string };

export const chipsOf = (categories: readonly CatalogCategory[], label: (section: CatalogCategory) => string, image: (section: CatalogCategory) => string): Chip[] =>
  categories.map((section) => ({ id: section.id, label: label(section), image: image(section) }));

/** The page's own two words for this row, so the owner reads them in their screen's language; a renamed title stays. */
const BAND = { en: "Browse categories", ar: "تصفح الفئات" };

export function MenuChips({ chips }: { chips: Chip[] }) {
  const { businessId, pageId, locale, model } = useSetup();
  const key = JSON.stringify(chips);
  const arrange = useCallback((doc: Document) => {
    const row = doc.getElementById("chips");
    if (!row) return;
    const ar = locale === "ar";
    const heading = doc.querySelector<HTMLElement>("section.categories .section-title");
    if (heading && [BAND.en, BAND.ar].includes(heading.textContent?.trim() ?? "")) { heading.textContent = BAND[locale]; heading.dir = "auto"; }
    row.dir = "ltr";
    const list: Chip[] = [{ id: "all", label: ar ? "الكل" : "All", image: "" }, ...(JSON.parse(key) as Chip[])];
    row.replaceChildren(...list.map((chip, index) => {
      const button = doc.createElement("span");
      button.className = "chip";
      const photo = doc.createElement(chip.image ? "img" : "span");
      photo.className = "chip-photo";
      photo.setAttribute("style", "width:44px;height:44px");
      if (chip.image) (photo as HTMLImageElement).src = chip.image;
      else photo.textContent = [...chip.label.trim()][0]?.toUpperCase() ?? "";
      button.appendChild(photo);
      if (index === 0) {
        // the chosen chip: its pill starts at the photo's left edge and runs to the end of the label, as catalog.js places it
        const label = doc.createElement("span");
        label.setAttribute("dir", "auto");
        label.setAttribute("style", "margin-left:-44px;height:44px;display:flex;align-items:center;padding:0 16px 0 52px;border-radius:22px;background:var(--primary);color:var(--white);font:600 var(--fs-caption)/44px 'Open Sans',sans-serif;white-space:nowrap");
        label.textContent = chip.label;
        button.appendChild(label);
      }
      return button;
    }));
  }, [key, locale]);
  return (
    <PagePicture businessId={businessId} pageId={pageId} locale={locale} model={model} cut={CHIPS_CUT} testId="setup-menu-picture" help="list.picture"
      title={locale === "ar" ? "أقسام قائمتك كما يراها العميل" : "Your sections as guests see them"} maxHeight="7.5rem" arrange={arrange} />
  );
}
