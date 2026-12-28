// Owns what the "photos" screen keeps of photos that are not saved yet: how many there are for each section, never the
// photos. A reload lets the files go, and the screen then says how many to pick again. Excludes drawing and saving.
import { clearedAs } from "@/apps/owner/sign-out/device-data";

/** How many photos, by section id ("" for items in no section). */
export type Lost = Record<string, number>;

const keyOf = (businessId: string, pageId: string) => `nextap.owner.setup.photos.lost.${businessId}.${pageId}`;

export function readLost(businessId: string, pageId: string): Lost {
  try { return (JSON.parse(globalThis.localStorage?.getItem(keyOf(businessId, pageId)) ?? "null") as Lost | null) ?? {}; } catch { return {}; }
}

export function writeLost(businessId: string, pageId: string, lost: Lost, waiting: readonly string[]): void {
  if (clearedAs() === "all") return;
  const all: Lost = { ...lost };
  for (const sectionId of waiting) all[sectionId] = (all[sectionId] ?? 0) + 1;
  try {
    if (Object.keys(all).length) globalThis.localStorage?.setItem(keyOf(businessId, pageId), JSON.stringify(all));
    else globalThis.localStorage?.removeItem(keyOf(businessId, pageId));
  } catch { /* full or blocked: nothing to say after a reload */ }
}
