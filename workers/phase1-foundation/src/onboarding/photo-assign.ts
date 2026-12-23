// Owns giving a batch's photos their items once every photo is matched (workflow 1.6): each item gets one main photo, the stronger match wins (greedy by confidence),
// and an item that already has a photo in the draft is never given a new main photo. A photo DECIDED for an item that already has one (in the draft, or from a stronger photo of this
// batch) is kept for it as a more photo (`auto` with reason "extra_photo", owner request 2026-12-21: every photo decided for one item goes on it); any suggestion whose
// item already has a photo is suggested for the same item as an extra photo, which the owner adds or skips.
// A suggestion keeps all its candidates. Pure; excludes asking the models (product-photos.ts, photo-tree.ts).

/** More photos one item can get from one batch: no cap of its own (owner request 2026-12-21: every decided photo of an item goes on it); the catalog's safety ceiling
 *  (domain/catalog.ts MORE_PRODUCT_PHOTOS) is applied by the owner app, which hands back what does not fit. */
export const MORE_PHOTOS_PER_BATCH = Number.POSITIVE_INFINITY;

/** One photo's match as ids: `candidates` best first (the `itemId` first when there is one); `confidence` ranks claims on the same item. */
export interface Claim { match: "auto" | "suggested" | "none"; itemId?: string | undefined; candidates: string[]; confidence: number; /** The item already has a photo (in the draft or from a stronger photo of this batch). */ reason?: "extra_photo" | undefined; /** A suggested more photo the owner app checks against the item's own photo of an earlier batch of the same call (checkMorePhotos). */ confirm?: true | undefined }

/** `taken`: items that already hold a photo in the draft (earlier batches). The owner replaces one by confirming a suggestion or with "change". */
/** `moreAllowed`: false for the services cards and branches, which hold one photo each (a decided photo for a card that has one is then only suggested). */
export function assignBatch(claims: readonly Claim[], taken: ReadonlySet<string>, moreAllowed = true): Claim[] {
  const winners = new Map<string, number>();
  const autos = claims.flatMap((claim, index) => claim.match === "auto" && claim.itemId && !taken.has(claim.itemId) ? [{ index, claim }] : [])
    .sort((a, b) => b.claim.confidence - a.claim.confidence || a.index - b.index);
  for (const { index, claim } of autos) if (!winners.has(claim.itemId!)) winners.set(claim.itemId!, index);
  // the decided photos that are not an item's main one, strongest first: each item keeps up to MORE_PHOTOS_PER_BATCH of them as more photos
  const more = new Map<string, number[]>();
  claims.map((claim, index) => ({ claim, index })).filter(({ claim, index }) => claim.match === "auto" && claim.itemId && winners.get(claim.itemId) !== index)
    .sort((a, b) => b.claim.confidence - a.claim.confidence || a.index - b.index)
    .forEach(({ claim, index }) => { const list = more.get(claim.itemId!) ?? []; if (moreAllowed && list.length < MORE_PHOTOS_PER_BATCH) more.set(claim.itemId!, [...list, index]); });
  return claims.map((claim, index) => {
    if (claim.match === "auto" && claim.itemId && winners.get(claim.itemId) === index) return { ...claim, candidates: [claim.itemId, ...claim.candidates.filter((id) => id !== claim.itemId && !winners.has(id))] };
    if (claim.match === "auto" && claim.itemId && more.get(claim.itemId)?.includes(index)) return { ...claim, candidates: [claim.itemId, ...claim.candidates.filter((id) => id !== claim.itemId)], reason: "extra_photo" };
    if (claim.match === "auto" && claim.itemId) return { match: "suggested", itemId: claim.itemId, candidates: [claim.itemId, ...claim.candidates.filter((id) => id !== claim.itemId)], confidence: claim.confidence, reason: "extra_photo" };
    // A suggestion keeps all its candidates (the owner can still use one that has a photo); one for an item that has a photo is marked as its extra photo.
    const wanted = claim.match === "none" ? undefined : claim.itemId ?? claim.candidates[0];
    if (!wanted) return { match: "none", candidates: claim.candidates, confidence: claim.confidence };
    const owned = winners.has(wanted) || taken.has(wanted);
    return { match: "suggested", itemId: wanted, candidates: [wanted, ...claim.candidates.filter((id) => id !== wanted)], confidence: claim.confidence, ...(owned ? { reason: "extra_photo" as const } : {}) };
  });
}
