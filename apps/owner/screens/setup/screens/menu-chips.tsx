// Owns the picture on the "sections" screen: the guest menu's row of categories in the page's own style, filled with the
// sections as they stand. The row is the page's own, drawn by its renderer; the chips are built as the page's script
// builds them (catalog.js), since a picture runs no script. Excludes the picture frame (live-editor/picture/).
import { useCallback } from "react";
import { PAGE_PARTS } from "@/apps/owner/screens/live-editor/picture/page-parts";
import { PagePicture } from "@/apps/owner/screens/live-editor/picture/page-picture";
import type { PictureCut } from "@/apps/owner/screens/live-editor/picture/picture-html";
import type { CatalogCategory } from "@/apps/owner/screens/catalog/catalog-model";
import { useSetup } from "../step";

/** The menu's own styles, which the page's script brings when the menu is opened. */
const MENU_STYLES = "/profile-assets/site/site-overlay.css";

const CHIPS_CUT: PictureCut = {
  target: PAGE_PARTS.chipsBar,
  head: false,
  adjust: (doc) => {
    const styles = doc.createElement("link");
    styles.rel = "stylesheet";
    styles.href = MENU_STYLES;
    doc.head.appendChild(styles);
    // the menu is a page of its own that the script opens; a picture shows it at once, without the rest
    for (let node = doc.querySelector<HTMLElement>(PAGE_PARTS.chipsBar); node && node !== doc.body; node = node.parentElement) {
      for (const [name, value] of [["display", "block"], ["visibility", "visible"], ["opacity", "1"], ["transform", "none"], ["position", "static"], ["content-visibility", "visible"], ["contain", "none"]] as const) node.style.setProperty(name, value, "important");
      if (!node.matches(PAGE_PARTS.chipsBar)) for (const [name, value] of [["height", "auto"], ["min-height", "0"], ["padding", "0"]] as const) node.style.setProperty(name, value, "important");
    }
    doc.querySelector<HTMLElement>(PAGE_PARTS.bar)?.style.setProperty("display", "none");
  },
};

export type Chip = { id: string; label: string; image: string };

export const chipsOf = (categories: readonly CatalogCategory[], label: (section: CatalogCategory) => string, image: (section: CatalogCategory) => string): Chip[] =>
  categories.map((section) => ({ id: section.id, label: label(section), image: image(section) }));

/** The mark on the chosen chip: pressed again, it opens the list of names (catalog.js). */
const LIST_ICON = '<svg class="chip-list" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M5 12h14M5 17h9"/></svg>';

/** The row as the menu opens: "All" chosen, every other category its round photo, or its first letter, over its name. */
function fillChips(doc: Document, chips: readonly Chip[], locale: "en" | "ar") {
  const row = doc.querySelector<HTMLElement>(PAGE_PARTS.chips);
  if (!row) return;
  row.dir = locale === "ar" ? "rtl" : "ltr";
  row.replaceChildren(...[{ id: "all", label: locale === "ar" ? "الكل" : "All", image: "" }, ...chips].map((chip, index) => {
    const button = doc.createElement("button"), inside = doc.createElement("span"), text = doc.createElement("span");
    const photo = doc.createElement(chip.image ? "img" : "span");
    button.className = "chip";
    button.setAttribute("aria-pressed", String(!index));
    inside.className = "chip-in";
    photo.className = "chip-photo";
    if (chip.image) (photo as HTMLImageElement).src = chip.image;
    else photo.textContent = [...chip.label.trim()][0]?.toUpperCase() ?? "";
    text.className = "chip-text";
    text.dir = "auto";
    text.textContent = chip.label;
    inside.appendChild(photo);
    inside.appendChild(text);
    inside.insertAdjacentHTML("beforeend", LIST_ICON);
    button.appendChild(inside);
    return button;
  }));
}

export function MenuChips({ chips }: { chips: Chip[] }) {
  const { businessId, pageId, locale, model } = useSetup();
  const key = JSON.stringify(chips);
  const arrange = useCallback((doc: Document) => fillChips(doc, JSON.parse(key) as Chip[], locale), [key, locale]);
  return (
    <PagePicture businessId={businessId} pageId={pageId} locale={locale} model={model} cut={CHIPS_CUT} testId="setup-menu-picture" help="list.picture"
      title={locale === "ar" ? "أقسام قائمتك كما يراها العميل" : "Your sections as guests see them"} maxHeight="7.5rem" arrange={arrange} />
  );
}
