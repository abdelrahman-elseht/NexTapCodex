// Covers the owner's category chip photo field (owner decision 2026-12-16): a category's window on the Products screen
// shows a Photo picker (upload, or choose from the page's product photos) in English and Arabic, a chosen photo can be
// removed, and the save sends the photo only when one is set. Excludes the upload pipeline (photo-picker.tsx) and the
// server save (tests/integration/phase2-schema/catalog-category-photo.test.ts).
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CategorySheet, categorySaveBlocked } from "@/apps/owner/screens/catalog/category-sheet";
import { toCatalogPayload, type CatalogCategory } from "@/apps/owner/screens/catalog/catalog-model";
import { CategoryPhotoField } from "@/apps/owner/screens/live-editor/editors/category-photo-field";
import { PhotoPicker } from "@/apps/owner/screens/live-editor/editors/photo-picker";

// The window itself is drawn in place: a portal renders nothing without a browser.
vi.mock("@/apps/owner/screens/catalog/sheet-parts", async (original) => ({
  ...await original<typeof import("@/apps/owner/screens/catalog/sheet-parts")>(),
  BottomSheet: ({ children }: { children: ReactNode }) => <>{children}</>,
  SheetFrame: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

const drinks: CatalogCategory = { id: "drinks", title: { en: "Drinks", ar: "مشروبات" } };
const withPhoto: CatalogCategory = { ...drinks, imageAssetId: "photo-1", imageContentType: "image/webp" };
const ctx = { businessId: "b1", pageId: "p1", locale: "en" as const };

/** Every element in a rendered tree (CategoryPhotoField uses no hooks, so calling it gives its tree). */
function elements(node: ReactNode): ReactElement<Record<string, unknown>>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement<Record<string, unknown>>(node)) return [];
  return [node, ...elements(node.props.children as ReactNode)];
}

describe("category photo", () => {
  it("shows a photo picker in a category's window, in English and Arabic", () => {
    const panel = (locale: "en" | "ar") => renderToStaticMarkup(<CategorySheet businessId="b1" pageId="p1" locale={locale} pageLanguage={undefined} categories={[drinks]} products={[]}
      category={drinks} saving={false} onSave={vi.fn()} onClose={vi.fn()} onDirty={vi.fn()} />);
    expect(panel("en")).toContain("Choose photo");
    expect(panel("en")).toContain("Without one, the menu shows a photo of a product in this category.");
    expect(panel("ar")).toContain("اختيار صورة");
    expect(panel("ar")).toContain("بدونها تعرض القائمة صورة منتج من هذه الفئة");
  });

  it("shows the chosen photo from the owner preview route and offers to remove it", () => {
    const html = renderToStaticMarkup(<CategoryPhotoField ctx={ctx} category={withPhoto} onChange={vi.fn()} />);
    expect(html).toContain("Change photo");
    expect(html).toContain("/preview/media/photo-1.webp");
    expect(html).toContain("Remove photo");
    expect(renderToStaticMarkup(<CategoryPhotoField ctx={{ ...ctx, locale: "ar" }} category={withPhoto} onChange={vi.fn()} />)).toContain("إزالة الصورة");
  });

  it("offers the page's product photos (catalog size) with one crop, and saves the picked or uploaded photo on the category", () => {
    const onChange = vi.fn();
    const tree = elements(CategoryPhotoField({ ctx, category: drinks, onChange }));
    const picker = tree.find((element) => element.type === PhotoPicker)!;
    expect(picker.props).toMatchObject({ slot: "catalog", windowCrop: false, libraryLabel: "Choose from your photos" });
    (picker.props.onChange as (next: object) => void)({ src: "", alt: "Drinks", mediaAssetId: "photo-2", mediaContentType: "image/avif" });
    expect(onChange).toHaveBeenLastCalledWith({ ...drinks, imageAssetId: "photo-2", imageContentType: "image/avif" });
    const remove = elements(CategoryPhotoField({ ctx, category: withPhoto, onChange })).find((element) => element.props.onClick && element.type !== PhotoPicker)!;
    (remove.props.onClick as () => void)();
    expect(onChange).toHaveBeenLastCalledWith({ ...withPhoto, imageAssetId: null, imageContentType: null });
  });

  it("sends the category photo id on save only when one is set", () => {
    const payload = toCatalogPayload({ categories: [withPhoto, { ...drinks, id: "food", imageAssetId: null }], products: [] });
    expect(payload.categories).toEqual([
      { id: "drinks", title: { en: "Drinks", ar: "مشروبات" }, imageAssetId: "photo-1" },
      { id: "food", title: { en: "Drinks", ar: "مشروبات" } },
    ]);
  });

  it("blocks category save while a photo upload is preparing", () => {
    expect(categorySaveBlocked(false, 1)).toBe(true);
    expect(categorySaveBlocked(false, 0)).toBe(false);
  });
});
