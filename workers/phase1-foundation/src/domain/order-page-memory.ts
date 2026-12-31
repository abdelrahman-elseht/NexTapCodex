// Owns what one Worker isolate remembers so that guest orders and order checks cost the shared D1 database less (load
// test: docs/known-issues/orders-reaching-the-cashier.md problem 8). Only two things that can never change are held:
// 1. the order read's parts of a publication's snapshot (order-page-read.ts). A live publication's snapshot_json never
//    changes: every publish, sold-out switch and page refresh makes a new publication id, and publication-archive.ts only
//    touches rows that are not live, putting the same bytes back. The read still asks D1 on every order which
//    publication is live, and uses held values only for that one, so nothing here can be stale.
// 2. the page a slug names: slug_registry rows are never deleted or moved to another page.
// Nothing personal is held, only published menu text. Bounded, oldest used out first. No timers, no Cache API.

/** The values order-page-read.ts takes from snapshot_json, as D1 returns them (strings: each order parses its own copy). */
export type SnapshotValues = { pricing: string | null; menuTimes: number | null; orderPlan: string | null; orderRemote: string | null;
  shownLanguage: string | null; presetId: string | null; deals: string | null };
type Held = { publicationId: string; values: SnapshotValues; chars: number };

/** Pages held, and their characters together (a JavaScript string takes up to 2 bytes each, so at most about 8 MB). */
export const HELD_PAGES_MAX = 500, HELD_CHARS_MAX = 4_000_000;
/** A page with more than this is not held: it is read from D1 on every order. */
export const HELD_PAGE_CHARS_MAX = 400_000;
export const REMEMBERED_SLUGS_MAX = 5_000;

const pages = new Map<string, Held>(), slugs = new Map<string, string>();
let chars = 0;

/** A Map keeps the order of insertion: putting a used entry back makes the first one the oldest used. */
function used<T>(map: Map<string, T>, key: string): T | undefined {
  const value = map.get(key);
  if (value !== undefined) { map.delete(key); map.set(key, value); }
  return value;
}

function drop(slug: string): void {
  chars -= pages.get(slug)?.chars ?? 0;
  pages.delete(slug);
}

/** What is held for this slug's page, and of which publication. The values hold only while that publication is live. */
export const heldSnapshot = (slug: string): { publicationId: string; values: SnapshotValues } | undefined => used(pages, slug);

/** Keeps a whole set of one publication's values (every one asked from D1, whatever the order needed) in place of the slug's last. */
export function holdSnapshot(slug: string, publicationId: string, row: SnapshotValues): void {
  drop(slug);
  const { pricing, menuTimes, orderPlan, orderRemote, shownLanguage, presetId, deals } = row;
  const size = [pricing, orderPlan, orderRemote, shownLanguage, presetId, deals].reduce((sum, value) => sum + String(value ?? "").length, slug.length + publicationId.length);
  if (size > HELD_PAGE_CHARS_MAX) return;
  // copied field by field: the row also has the live values, which are never held
  pages.set(slug, { publicationId, values: { pricing, menuTimes, orderPlan, orderRemote, shownLanguage, presetId, deals }, chars: size });
  chars += size;
  for (const oldest of pages.keys()) {
    if (pages.size <= HELD_PAGES_MAX && chars <= HELD_CHARS_MAX) break;
    drop(oldest);
  }
}

export const rememberedPage = (slug: string): string | undefined => used(slugs, slug);

/** Found pages only: a slug that names no page today may name one tomorrow. */
export function rememberPage(slug: string, pageId: string): void {
  slugs.delete(slug);
  slugs.set(slug, pageId);
  if (slugs.size > REMEMBERED_SLUGS_MAX) slugs.delete(slugs.keys().next().value!);
}

/** For tests, which write a live snapshot in place or open another database under the same slugs. */
export function forgetOrderPages(): void {
  pages.clear();
  slugs.clear();
  chars = 0;
}
