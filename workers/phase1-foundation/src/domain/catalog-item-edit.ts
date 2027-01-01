// Owns changing or adding one menu item without the client sending the whole menu: the server reads the draft, changes
// one item and saves it through saveCatalog (same validation, photo limits, revision fence), and audits what changed,
// before and after, with who and from where (owner app or bot). Excludes publishing (catalog-publication.ts and the bot's
// publish queue) and the bot's choice of what to change.
import type { D1Database } from "@cloudflare/workers-types";
import { getCatalog, getEffectiveCatalogPageId, saveCatalog, type Catalog, type CatalogCategoryInput, type CatalogProduct, type CatalogProductInput } from "./catalog";
import { MAX_PRICE_MINOR } from "./catalog-limits";
import { DomainError } from "./errors";

export type ItemText = { en?: string | undefined; ar?: string | undefined };
type StoredText = Partial<Record<"en" | "ar", string>>;
export type CatalogItemChange =
  | { field: "price"; priceMinor: number }
  /** A size or other choice's full price; stored as the amount over the item's price, so it cannot be below it. */
  | { field: "option_price"; groupIndex: number; valueIndex: number; priceMinor: number }
  | { field: "visible"; visible: boolean }
  | { field: "title"; title: ItemText }
  | { field: "description"; description: ItemText }
  /** Puts back fields an audit row recorded (the bot's Undo); options only when the row kept them. */
  | { field: "restore"; fields: { priceMinor: number | null; visible: boolean; title: Record<string, string>; description: StoredText; options?: unknown[] | undefined } };

export type ChangeSource = "owner_app" | "bot";

/** The fields a change can touch, as they were and as they are now: the audit row and the bot's Undo read this. */
export interface ItemFields { priceMinor: number | null; visible: boolean; title: StoredText; description: StoredText; options: unknown[] }

export interface ItemEditResult {
  catalog: Catalog;
  productId: string;
  before: ItemFields | null;
  after: ItemFields;
  /** The draft had no unpublished edits before this change, so publishing now publishes only this change. */
  draftWasClean: boolean;
  auditId: string;
}


function fieldsOf(product: CatalogProductInput): ItemFields {
  return { priceMinor: product.priceMinor, visible: product.visible, title: { ...product.title },
    description: { ...(product.description ?? {}) }, options: structuredClone(product.options) };
}

function cleanText(text: ItemText): StoredText {
  const result: StoredText = {};
  for (const language of ["en", "ar"] as const) {
    const value = text[language]?.trim();
    if (value) result[language] = value;
  }
  return result;
}

function applyChange(product: CatalogProductInput, change: CatalogItemChange): CatalogProductInput {
  switch (change.field) {
    case "price":
      if (!Number.isSafeInteger(change.priceMinor) || change.priceMinor < 0 || change.priceMinor > MAX_PRICE_MINOR) throw new DomainError("invalid_price", 400);
      return { ...product, priceMinor: change.priceMinor };
    case "visible":
      return { ...product, visible: change.visible };
    case "title": {
      const title: Record<string, string> = { ...product.title, ...cleanText(change.title) };
      return { ...product, title };
    }
    case "description":
      return { ...product, description: { ...(product.description ?? {}), ...cleanText(change.description) } };
    case "restore": {
      const { priceMinor, visible, title, description, options } = change.fields;
      const restored: CatalogProductInput = { ...product, priceMinor, visible, title: { ...title }, ...(options ? { options: structuredClone(options) } : {}) };
      if (Object.keys(description).length) restored.description = { ...description }; else delete restored.description;
      return restored;
    }
    case "option_price": {
      const options = structuredClone(product.options) as Array<{ values?: unknown[] }>;
      const group = options[change.groupIndex];
      const value = group && Array.isArray(group.values) ? group.values[change.valueIndex] : undefined;
      if (value === undefined) throw new DomainError("option_not_found", 404);
      if (product.priceMinor === null) throw new DomainError("item_has_no_price", 409);
      const delta = change.priceMinor - product.priceMinor;
      if (!Number.isSafeInteger(change.priceMinor) || delta < 0) throw new DomainError("option_price_below_item_price", 400);
      const label = typeof value === "object" && value !== null && "label" in value ? undefined : value;
      group!.values![change.valueIndex] = label === undefined
        ? { ...(value as Record<string, unknown>), priceMinorDelta: delta }
        : { label, priceMinorDelta: delta };
      return { ...product, options };
    }
  }
}

function toInput(product: CatalogProduct): CatalogProductInput {
  const input: CatalogProductInput & { position?: number } = { ...product };
  delete input.position;
  return input;
}

/** A menu as saveCatalog takes it, unchanged: its times are left out of the sections, which keeps the stored ones. */
export const catalogInput = (catalog: Catalog): { categories: CatalogCategoryInput[]; products: CatalogProductInput[] } => ({
  categories: catalog.categories.map((category) => ({ id: category.id, title: category.title, ...(category.imageAssetId ? { imageAssetId: category.imageAssetId } : {}) })),
  products: catalog.products.map(toInput) });

/** The page's draft; linked_catalog_is_read_only when it shows another page's menu. */
export async function loadEditableCatalog(db: D1Database, scope: { businessId: string; pageId: string }): Promise<Catalog> {
  if (await getEffectiveCatalogPageId(db, scope.businessId, scope.pageId) !== scope.pageId) throw new DomainError("linked_catalog_is_read_only", 409);
  const catalog = await getCatalog(db, scope);
  if (!catalog) throw new DomainError("page_not_found", 404);
  return catalog;
}

function auditStatement(db: D1Database, input: { id: string; actorId: string; businessId: string; productId: string; operation: string;
  source: ChangeSource; revision: number; before: ItemFields | null; after: ItemFields; at: string }) {
  // Options can be long; the audit row keeps them only while the row stays within its 4 KB limit.
  let metadata = JSON.stringify({ source: input.source, revision: input.revision, before: input.before, after: input.after });
  if (new TextEncoder().encode(metadata).byteLength > 4096) {
    const trim = (fields: ItemFields | null) => fields && { ...fields, options: [] as unknown[], optionsTrimmed: true };
    metadata = JSON.stringify({ source: input.source, revision: input.revision, before: trim(input.before), after: trim(input.after) });
  }
  return db.prepare(`INSERT INTO audit_events (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
    VALUES (?,?,?,?,'catalog_product',?,'succeeded',?,?)`)
    .bind(input.id, input.actorId, input.operation, input.businessId, input.productId, metadata, input.at);
}

/** Changes one item of the draft. expectedRevision fences the owner app's copy; the bot passes none and edits the
 *  draft as it is now (the save is still fenced on the revision it just read). */
export async function editCatalogItem(db: D1Database, input: { businessId: string; pageId: string; productId: string;
  changes: CatalogItemChange[]; expectedRevision?: number; actorId: string; source: ChangeSource; now: Date }): Promise<ItemEditResult> {
  if (!input.changes.length || input.changes.length > 10) throw new DomainError("invalid_item_changes", 400);
  const catalog = await loadEditableCatalog(db, input);
  if (input.expectedRevision !== undefined && catalog.revision !== input.expectedRevision) throw new DomainError("revision_conflict", 409);
  const current = catalog.products.find((product) => product.id === input.productId);
  if (!current) throw new DomainError("product_not_found", 404);
  const changed = input.changes.reduce(applyChange, toInput(current));
  return save(db, input, catalog, current.id, fieldsOf(current), changed, "catalog.product.update");
}

/** Adds one item at the end of the menu (and of the category when one is given). Hidden until published, like any draft. */
export async function addCatalogItem(db: D1Database, input: { businessId: string; pageId: string; item: { title: ItemText; description?: ItemText;
  priceMinor: number | null; categoryId?: string }; expectedRevision?: number; actorId: string; source: ChangeSource; now: Date }): Promise<ItemEditResult> {
  const catalog = await loadEditableCatalog(db, input);
  if (input.expectedRevision !== undefined && catalog.revision !== input.expectedRevision) throw new DomainError("revision_conflict", 409);
  if (input.item.categoryId && !catalog.categories.some((category) => category.id === input.item.categoryId)) throw new DomainError("category_not_found", 404);
  const price = input.item.priceMinor;
  if (price !== null && (!Number.isSafeInteger(price) || price < 0 || price > MAX_PRICE_MINOR)) throw new DomainError("invalid_price", 400);
  const id = crypto.randomUUID();
  const description = cleanText(input.item.description ?? {});
  const added: CatalogProductInput = { id, productCode: id, title: cleanText(input.item.title) as Record<string, string>,
    ...(Object.keys(description).length ? { description } : {}), options: [], priceMinor: price, visible: true,
    priceVisible: price !== null, statusLabels: {}, imageAssetId: null, categoryIds: input.item.categoryId ? [input.item.categoryId] : [], customFields: {} };
  return save(db, input, catalog, id, null, added, "catalog.product.create");
}

async function save(db: D1Database, input: { businessId: string; pageId: string; actorId: string; source: ChangeSource; now: Date },
  catalog: Catalog, productId: string, before: ItemFields | null, changed: CatalogProductInput, operation: string): Promise<ItemEditResult> {
  const { categories, products: current } = catalogInput(catalog);
  const products = current.map((product) => product.id === productId ? changed : product);
  if (!before) products.push(changed);
  const at = input.now.toISOString();
  const saved = await saveCatalog(db, { businessId: input.businessId, pageId: input.pageId, expectedRevision: catalog.revision,
    categories, products, updatedAt: at });
  const after = fieldsOf(saved.products.find((product) => product.id === productId) ?? changed);
  const auditId = crypto.randomUUID();
  await auditStatement(db, { id: auditId, actorId: input.actorId, businessId: input.businessId, productId, operation,
    source: input.source, revision: saved.revision, before, after, at }).run();
  return { catalog: saved, productId, before, after, draftWasClean: catalog.revision === catalog.publishedRevision, auditId };
}
