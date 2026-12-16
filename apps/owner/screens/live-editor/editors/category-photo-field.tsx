// Owns one category's chip photo field: upload a photo, choose one of the page's product photos, or remove it.
// Shared by the live editor's category editor (catalog-categories-editor.tsx) and the Catalog screen's categories panel
// (screens/catalog/categories-panel.tsx). Excludes saving (PUT /catalog by the caller) and the upload pipeline (photo-picker.tsx).
import { Button } from "@/apps/shared/components/ui/button";
import type { CatalogCategory } from "@/apps/owner/screens/catalog/catalog-model";
import { pick } from "../copy";
import { PhotoPicker, type EditorContext } from "./photo-picker";

type Props = { ctx: EditorContext; category: CatalogCategory; onChange: (next: CatalogCategory) => void };

export function CategoryPhotoField({ ctx, category, onChange }: Props) {
  const { locale } = ctx;
  const name = category.title[locale] || category.title.en || category.title.ar;
  const { imageAssetId, imageContentType } = category;
  return (
    <div className="grid gap-2">
      {/* catalog slot: the same photo size as a product photo, so the library lists the page's product photos */}
      <PhotoPicker
        ctx={ctx}
        slot="catalog"
        windowCrop={false}
        label={pick(locale, "Photo", "الصورة")}
        libraryLabel={pick(locale, "Choose from your photos", "اختر من صورك")}
        alt={name}
        image={imageAssetId ? { src: "", alt: name, mediaAssetId: imageAssetId, ...(imageContentType ? { mediaContentType: imageContentType } : {}) } : null}
        onChange={(next) => onChange({ ...category, imageAssetId: next.mediaAssetId ?? null, imageContentType: next.mediaContentType ?? null })}
      />
      {imageAssetId
        ? <Button type="button" variant="ghost" className="min-h-11 justify-self-start" onClick={() => onChange({ ...category, imageAssetId: null, imageContentType: null })}>
          {pick(locale, "Remove photo", "إزالة الصورة")}
        </Button>
        : <p className="text-sm text-muted-foreground">{pick(locale, "Optional. Without one, the menu shows a photo of a product in this category.", "اختياري. بدونها تعرض القائمة صورة منتج من هذه الفئة.")}</p>}
    </div>
  );
}
