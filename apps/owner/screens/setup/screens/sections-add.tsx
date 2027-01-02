// Owns "Add your menu", the "sections" screen with nothing read: type items, paste a list, or tick the ready sections of a
// café and their common items. No photo is read and no price is filled in. Excludes the windows' own contents
// (menu-sheets.tsx) and saving.
import { ChevronRight, ClipboardPaste, Keyboard, type LucideIcon } from "lucide-react";
import { arCount, enCount } from "@/apps/shared/plural";
import type { CatalogCategory, CatalogDraft, CatalogProduct, Localized } from "@/apps/owner/screens/catalog/catalog-model";
import { Tick } from "./menu-fields";
import { findSection, itemsIn, newItem, newSection, removeSection, say, type Lang } from "./menu-model";
import { READY_SECTIONS, type ReadySection } from "./menu-lists";

type Change = (change: (draft: CatalogDraft) => CatalogDraft) => void;

const sameName = (product: CatalogProduct, title: Localized) => product.title.en === title.en || product.title.ar === title.ar;

/** Adds a ready section once. */
export function addReady(menu: CatalogDraft, ready: ReadySection, onChange: Change): CatalogCategory {
  const found = findSection(menu.categories, ready.title);
  if (found) return found;
  const section = newSection(ready.title);
  onChange((draft) => (findSection(draft.categories, ready.title) ? draft : { ...draft, categories: [...draft.categories, section] }));
  return section;
}

/** Ticks or unticks one common item of a ready section; the section comes with its first item. */
export function toggleCommon(menu: CatalogDraft, ready: ReadySection, title: Localized, onChange: Change): void {
  const found = findSection(menu.categories, ready.title);
  const held = found && itemsIn(menu.products, found.id).find((product) => sameName(product, title));
  if (held) { onChange((draft) => ({ ...draft, products: draft.products.filter((product) => product.id !== held.id) })); return; }
  const section = found ?? newSection(ready.title);
  const item = newItem(title, section.id, null, menu.products);
  onChange((draft) => ({
    ...draft,
    categories: draft.categories.some((entry) => entry.id === section.id) ? draft.categories : [...draft.categories, section],
    products: draft.products.some((product) => product.id === item.id) ? draft.products : [...draft.products, item],
  }));
}

export const hasCommon = (menu: CatalogDraft, ready: ReadySection) => (title: Localized) => {
  const found = findSection(menu.categories, ready.title);
  return Boolean(found && itemsIn(menu.products, found.id).some((product) => sameName(product, title)));
};

type Props = {
  locale: Lang; menu: CatalogDraft; onChange: Change;
  onType: () => void; onPaste: () => void; onReady: (ready: ReadySection) => void; onSection: (section: CatalogCategory) => void;
};

export function AddMenu({ locale, menu, onChange, onType, onPaste, onReady, onSection }: Props) {
  const t = (en: string, ar: string) => (locale === "en" ? en : ar);
  const count = (n: number) => (locale === "en" ? enCount(n, "item") : arCount(n, ["صنف واحد", "صنفان", "أصناف", "صنفًا"]));
  const common = (n: number) => (locale === "en" ? `${n} common items to tick` : `${arCount(n, ["صنف شائع", "صنفان شائعان", "أصناف شائعة", "صنفًا شائعًا"])} تختار منها`);

  /** The tick of a ready section: adds it, or takes it away while it holds only common items with no price. */
  function toggle(ready: ReadySection) {
    const found = findSection(menu.categories, ready.title);
    if (!found) { addReady(menu, ready, onChange); return; }
    const held = itemsIn(menu.products, found.id);
    if (held.every((product) => product.priceMinor === null && ready.items.some((title) => sameName(product, title)))) {
      const ids = new Set(held.map((product) => product.id));
      // An item that is also in another section only leaves this one.
      onChange((draft) => removeSection({ ...draft, products: draft.products.filter((product) => !ids.has(product.id) || product.categoryIds!.length > 1) }, found.id, null));
    } else onSection(found);
  }

  const taken = new Set(READY_SECTIONS.flatMap((ready) => findSection(menu.categories, ready.title)?.id ?? []));
  const rows = [
    ...READY_SECTIONS.map((ready) => {
      const found = findSection(menu.categories, ready.title);
      const held = found ? itemsIn(menu.products, found.id).length : 0;
      return { key: ready.id, title: say(found?.title ?? ready.title, locale), on: Boolean(found), sub: held ? t(`${count(held)} added`, `المضاف: ${count(held)}`) : common(ready.items.length), tick: () => toggle(ready), open: () => onReady(ready) };
    }),
    ...menu.categories.filter((section) => !taken.has(section.id)).map((section) => (
      { key: section.id, title: say(section.title, locale), on: true, sub: count(itemsIn(menu.products, section.id).length), tick: () => onSection(section), open: () => onSection(section) }
    )),
  ];
  const tile = (Icon: LucideIcon, title: string, sub: string, press: () => void, testId: string) => (
    <button type="button" data-tile={testId} data-help={testId === "type" ? "tour.setup.sections.type" : "tour.setup.sections.paste"} onClick={press} className="grid content-start gap-0.5 rounded-2xl bg-muted p-3 text-start outline-none transition-transform focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.98]">
      <Icon aria-hidden="true" className="mb-1.5 size-6" />
      <span className="font-semibold">{title}</span>
      <span className="text-sm text-muted-foreground">{sub}</span>
    </button>
  );

  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        {tile(Keyboard, t("Type items", "اكتب الأصناف"), t("One after another", "واحدًا تلو الآخر"), onType, "type")}
        {tile(ClipboardPaste, t("Paste a list", "الصق قائمة"), t("From Excel or notes", "من إكسل أو الملاحظات"), onPaste, "paste")}
      </div>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-semibold">{t("Ready sections for a café", "أقسام جاهزة للمقهى")}</h2>
        <span className="text-xs text-muted-foreground">{t("Tick yours", "اختر ما عندك")}</span>
      </div>
      <ul className="grid">
        {rows.map((row) => (
          <li key={row.key} data-ready={row.key} className="flex items-center gap-2 border-b">
            <button type="button" role="checkbox" data-help="tour.setup.sections.tick" aria-checked={row.on} aria-label={row.title} onClick={row.tick} className="grid size-11 shrink-0 place-content-center rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50"><Tick on={row.on} /></button>
            <button type="button" data-open onClick={row.open} className="flex min-h-14 min-w-0 flex-1 items-center gap-2 py-1 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
              <span className="grid min-w-0 flex-1"><span className="truncate font-semibold"><bdi>{row.title}</bdi></span><span className="text-sm break-words text-muted-foreground">{row.sub}</span></span>
              <ChevronRight aria-hidden="true" className="size-[18px] shrink-0 text-muted-foreground rtl:-scale-x-100" />
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
