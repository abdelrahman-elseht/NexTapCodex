// Owns a stored menu as saveCatalog takes it. Types are its only imports, so the owner app can use what edits a menu (special-menu-edit.ts).
import type { Catalog, CatalogCategoryInput, CatalogProduct, CatalogProductInput } from "./catalog";

export function productInput(product: CatalogProduct): CatalogProductInput {
  const input: CatalogProductInput & { position?: number } = { ...product };
  delete input.position;
  return input;
}

/** A menu as saveCatalog takes it, unchanged: its times are left out of the sections, which keeps the stored ones. */
export const catalogInput = (catalog: Catalog): { categories: CatalogCategoryInput[]; products: CatalogProductInput[] } => ({
  categories: catalog.categories.map((category) => ({ id: category.id, title: category.title, ...(category.imageAssetId ? { imageAssetId: category.imageAssetId } : {}) })),
  products: catalog.products.map(productInput) });
