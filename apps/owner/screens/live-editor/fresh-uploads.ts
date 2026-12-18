// Owns the photos uploaded in this editor visit that no saved section uses yet, so a refused save (plan photo limit)
// or an upload that finished after its editor closed doesn't leave the photo stored and unused (e2e Dec 15).
// Excludes photos picked from the library: those were there before and stay.
import { ownerPath, ownerRequest } from "@/apps/owner/api";

const fresh = new Set<string>();

export function markFreshUpload(mediaAssetId: string): void {
  fresh.add(mediaAssetId);
}

/** Ids of this visit's uploads that appear in `rejected` (JSON of the refused content) but not in `kept` (the saved draft). */
export function unusedFreshUploads(rejected: string, kept: string): string[] {
  return [...fresh].filter((id) => rejected.includes(id) && !kept.includes(id));
}

/** Removes those uploads. A photo the page still uses is refused by the Worker (media_still_referenced) and kept. */
export async function removeFreshUploads(businessId: string, pageId: string, ids: string[]): Promise<void> {
  await Promise.all(ids.map(async (id) => {
    fresh.delete(id);
    await ownerRequest<void>(ownerPath(businessId, pageId, `/media/${encodeURIComponent(id)}`), { method: "DELETE" }).catch(() => undefined);
  }));
}

// Uploads still running: Done waits for them, so the photo isn't dropped from what gets saved (e2e Dec 15).
let inFlight = 0;
const listeners = new Set<() => void>();
const changed = () => { for (const listener of listeners) listener(); };

/** Counts an upload until the returned function is called (once). */
export function startUpload(): () => void {
  inFlight += 1; changed();
  let open = true;
  return () => { if (open) { open = false; inFlight -= 1; changed(); } };
}

export function subscribeUploads(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export const uploadsInFlight = (): number => inFlight;
