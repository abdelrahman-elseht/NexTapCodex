// Owns the catalog's size limits as plain constants (no imports), so the Worker routes, the onboarding trial and the owner and staff apps share one number.
/** A catalog holds at most this many products (owner decision 2026-12-20, raised from 100: real café menus have about 215 items).
 *  This is the technical ceiling; a plan can hold fewer (entitlements.ts maxItems, checked in catalog.ts assertPlanMenuLimits).
 *  Enforced by `assertCatalogProductCount`, the two catalog PUT routes' schemas and `TRIAL_PRODUCT_LIMIT`; D1 has no cross-row count constraint. */
export const CATALOG_PRODUCT_LIMIT = 300;
/** The published catalog JSON (`catalog_publications.snapshot_json` CHECK and the public R2 artifact) may not exceed this many bytes. */
export const CATALOG_SNAPSHOT_MAX_BYTES = 262144;
/** Text limits shared by the write validators (catalog-validation.ts) and the read parsers (catalog-records.ts): a record the write side accepts must read back. */
export const CATALOG_TITLE_MAX_LENGTH = 200;
export const CATALOG_DESCRIPTION_MAX_LENGTH = 2000;
export const CATALOG_STATUS_LABEL_MAX_LENGTH = 40;
/** An item's more photos after its own one (catalog.ts ProductMorePhoto): a safety ceiling only, owner request 2026-12-21 (no cap of two). */
export const MORE_PRODUCT_PHOTOS = 10;

/** The highest price of one item: 1,000,000 in the page's currency, in minor units. */
export const MAX_PRICE_MINOR = 100_000_000;
