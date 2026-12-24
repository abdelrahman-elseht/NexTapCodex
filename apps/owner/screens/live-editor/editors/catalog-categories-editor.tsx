// Owns the catalog category editor in the live editor dialog: rename, chip photo (category-photo-field.tsx), reorder with arrows, and add by name.
// Excludes product placement (catalog-products-editor.tsx) and persistence (catalog-api.ts). Category visibility is not in the catalog model, so there is no hide control.
import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { OwnerConflictError } from "@/apps/owner/api";
import { reorder, type CatalogCategory } from "@/apps/owner/screens/catalog/catalog-model";
import { asError } from "@/apps/owner/ui";
import { pick } from "../copy";
import { loadCatalog, saveCatalog, type CatalogState } from "./catalog-api";
import { CategoryPhotoField } from "./category-photo-field";
import { EditorFooter } from "./editor-footer";
import type { EditorContext } from "./photo-picker";

type Props = { ctx: EditorContext; onSaved: () => void; onCancel: () => void };

export function CatalogCategoriesEditor({ ctx, onSaved, onCancel }: Props) {
  const { locale } = ctx;
  const [catalog, setCatalog] = useState<CatalogState | null>(null);
  const [categories, setCategories] = useState<CatalogCategory[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadCatalog(ctx).then((value) => {
      if (cancelled) return;
      setCatalog(value);
      setCategories(value.categories);
    }).catch((reason: unknown) => { if (!cancelled) setError(asError(reason).message); });
    return () => { cancelled = true; };
    // Loads once per opened editor; the screen remounts it for each open.
  }, []);

  if (!catalog) return error ? <p role="alert" className="px-4 py-4 text-sm text-destructive">{error}</p> : <p role="status" className="px-4 py-4 text-sm text-muted-foreground">{pick(locale, "Loading categories", "جار تحميل الفئات")}</p>;

  function rename(id: string, value: string) {
    setCategories(categories.map((category) => (category.id === id ? { ...category, title: { ...category.title, [locale]: value } } : category)));
  }

  function add() {
    const id = crypto.randomUUID();
    setCategories([...categories, { id, title: { en: "", ar: "" } }]);
  }

  async function save() {
    if (!catalog) return false;
    const refuse = (message: string) => { setError(message); return false; };
    if (categories.some((category) => !category.title[locale].trim())) return refuse(pick(locale, "Each category needs a name.", "كل فئة تحتاج إلى اسم."));
    setError(null);
    try {
      await saveCatalog(ctx, catalog, { categories, products: catalog.products });
      onSaved();
      return true;
    } catch (reason) {
      return refuse(reason instanceof OwnerConflictError
        ? pick(locale, "This catalog changed in another tab. Close and open it again.", "تغير الكتالوج في تبويب آخر. أغلقه وافتحه مرة أخرى.")
        : asError(reason).message);
    }
  }

  return (
    <>
      <ul className="grid gap-2 px-4 py-4">
        {categories.map((category, index) => (
          <li key={category.id} data-help="catalog.category" data-help-item={category.id} className="grid gap-2 rounded-xl border p-3">
            <div className="flex items-center gap-2">
              <Input
                aria-label={pick(locale, "Category name", "اسم الفئة")}
                value={category.title[locale]}
                onChange={(event) => rename(category.id, event.target.value)}
                className="min-h-11 flex-1"
              />
              <Button type="button" variant="outline" size="touch-icon" disabled={index === 0} aria-label={pick(locale, "Move up", "تحريك لأعلى")} onClick={() => setCategories(reorder(categories, index, -1))}>
                <ArrowUp aria-hidden="true" />
              </Button>
              <Button type="button" variant="outline" size="touch-icon" disabled={index === categories.length - 1} aria-label={pick(locale, "Move down", "تحريك لأسفل")} onClick={() => setCategories(reorder(categories, index, 1))}>
                <ArrowDown aria-hidden="true" />
              </Button>
            </div>
            <CategoryPhotoField ctx={ctx} category={category} onChange={(next) => setCategories(categories.map((entry) => (entry.id === next.id ? next : entry)))} />
          </li>
        ))}
        <li>
          <Button type="button" variant="outline" className="min-h-11 w-full" onClick={add}>
            <Plus aria-hidden="true" />
            {pick(locale, "Add category", "إضافة فئة")}
          </Button>
        </li>
        {error && <li role="alert" className="text-sm text-destructive">{error}</li>}
      </ul>
      <EditorFooter locale={locale} error={null} canDelete={false} onCancel={onCancel} onDone={save} onDelete={() => undefined} />
    </>
  );
}
