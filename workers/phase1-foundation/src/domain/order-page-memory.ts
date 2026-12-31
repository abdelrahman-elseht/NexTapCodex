// Owns what one Worker isolate remembers so that guest orders and order checks cost the shared D1 database less (load
// test: docs/known-issues/orders-reaching-the-cashier.md problem 8). Only two things that can never change are held:
// 1. the order read's parts of a publication's snapshot (order-page-read.ts). A live publication's snapshot_json never
//    changes: every publish, sold-out switch and page refresh makes a new publication id, and publication-archive.ts only
//    touches rows that are not live, putting the same bytes back. The read still asks D1 on every order which
//    publication is live, and uses held values only for that one, so nothing here can be stale.
// 2. the page a slug names: slug_registry rows are never deleted or moved to another page.
// Nothing personal is held, only published menu text. Bounded; when full a random entry goes. Not the oldest used: pages
// that order in turn, a few more than fit, would then each be dropped just before its next order and none would ever be
// served from memory. No timers, no Cache API.

/** The values order-page-read.ts takes from snapshot_json, as D1 returns them (strings: each order parses its own copy). */
export type SnapshotValues = { pricing: string | null; menuTimes: number | null; orderPlan: string | null; orderRemote: string | null;
  shownLanguage: string | null; presetId: string | null; deals: string | null };
type Held = { publicationId: string; values: SnapshotValues; chars: number };

/** Pages held, and their characters together. Sized for the load test's 500 cafes with twice its menu (12,388 characters of
 * pricing a page, so about 12.4 million). Worst case: 16 million characters of 2 bytes each (any Arabic makes a string 2 byte)
 * is 32 MB, plus under 2 MB for 2,000 entries' keys, objects and string headers: about 34 MB of an isolate's 128 MB. */
export const HELD_PAGES_MAX = 2_000, HELD_CHARS_MAX = 16_000_000;
/** A page with more than this is not held: it is read from D1 on every order. */
export const HELD_PAGE_CHARS_MAX = 400_000;
export const REMEMBERED_SLUGS_MAX = 5_000;

const pages = new Map<string, Held>(), slugs = new Map<string, string>();
let chars = 0;

/** Any one key of a Map that is not empty. Walking to it costs microseconds at these sizes, and only when full. */
function randomKey(map: Map<string, unknown>): string {
  const keys = map.keys();
  for (let skip = Math.floor(Math.random() * map.size); skip > 0; skip -= 1) keys.next();
  return keys.next().value!;
}

function drop(slug: string): void {
  chars -= pages.get(slug)?.chars ?? 0;
  pages.delete(slug);
}

/** What is held for this slug's page, and of which publication. The values hold only while that publication is live. */
export const heldSnapshot = (slug: string): { publicationId: string; values: SnapshotValues } | undefined => pages.get(slug);

/** Keeps a whole set of one publication's values (every one asked from D1, whatever the order needed) in place of the slug's last. */
export function holdSnapshot(slug: string, publicationId: string, row: SnapshotValues): void {
  drop(slug);
  const { pricing, menuTimes, orderPlan, orderRemote, shownLanguage, presetId, deals } = row;
  const size = [pricing, orderPlan, orderRemote, shownLanguage, presetId, deals].reduce((sum, value) => sum + String(value ?? "").length, slug.length + publicationId.length);
  if (size > HELD_PAGE_CHARS_MAX) return;
  while (pages.size >= HELD_PAGES_MAX || chars + size > HELD_CHARS_MAX) drop(randomKey(pages));
  // copied field by field: the row also has the live values, which are never held
  pages.set(slug, { publicationId, values: { pricing, menuTimes, orderPlan, orderRemote, shownLanguage, presetId, deals }, chars: size });
  chars += size;
}

export const rememberedPage = (slug: string): string | undefined => slugs.get(slug);

/** Found pages only: a slug that names no page today may name one tomorrow. */
export function rememberPage(slug: string, pageId: string): void {
  if (!slugs.has(slug) && slugs.size >= REMEMBERED_SLUGS_MAX) slugs.delete(randomKey(slugs));
  slugs.set(slug, pageId);
}

/** For tests, which write a live snapshot in place or open another database under the same slugs. */
export function forgetOrderPages(): void {
  pages.clear();
  slugs.clear();
  chars = 0;
}
