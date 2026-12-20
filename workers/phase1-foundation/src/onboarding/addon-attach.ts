// Owns putting the add-on groups read off a menu's Extras section (menu-extras.ts `ReadAddOn`) onto a product's own option groups (pure): a group goes
// onto the products of the sections it names, and only while the product's options still fit the catalog's 8192-byte cap (`CATALOG_OPTIONS_MAX_BYTES`).
// Shared by the staff trial's catalog (trial-catalog.ts) and the owner wizard's importer (apps/owner live-editor catalog-import.ts) so both attach alike.
import type { CatalogOptionGroup } from "../domain/catalog";
import { CATALOG_OPTIONS_MAX_BYTES, catalogOptionsBytes } from "../domain/catalog-validation";

/** The part of a read add-on that attaching needs (the group and the section names it goes to). */
export interface AttachableAddOn { group: CatalogOptionGroup; sections: readonly string[] }

/** `options` plus each add-on whose sections name `section`, a group that would push the options over the cap left out. */
export function attachAddOns<T extends CatalogOptionGroup>(options: readonly T[], section: string, addOns: readonly AttachableAddOn[]): Array<T | CatalogOptionGroup> {
  const name = section.trim();
  return addOns.filter((addOn) => name && addOn.sections.includes(name)).reduce<Array<T | CatalogOptionGroup>>((groups, addOn) =>
    (catalogOptionsBytes([...groups, addOn.group]) <= CATALOG_OPTIONS_MAX_BYTES ? [...groups, addOn.group] : groups), [...options]);
}
