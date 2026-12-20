// Owns giving a batch's photos their items once every photo is matched (workflow 1.6): no item gets two photos, the stronger match wins (greedy by confidence),
// an item that already has a photo in the draft is never filled automatically. A photo that was decided for such an item (or lost to a stronger photo of it) is
// not none and not another item: it is suggested for the same item as an "extra photo" (`reason`), which the owner adds or skips; so is any suggestion whose item already
// has a photo. A suggestion keeps all its candidates. Pure; excludes asking the models (product-photos.ts, photo-tree.ts).

/** One photo's match as ids: `candidates` best first (the `itemId` first when there is one); `confidence` ranks claims on the same item. */
export interface Claim { match: "auto" | "suggested" | "none"; itemId?: string | undefined; candidates: string[]; confidence: number; /** The item already has a photo (in the draft or from a stronger photo of this batch). */ reason?: "extra_photo" | undefined }

/** `taken`: items that already hold a photo in the draft (earlier batches). The owner replaces one by confirming a suggestion or with "change". */
export function assignBatch(claims: readonly Claim[], taken: ReadonlySet<string>): Claim[] {
  const winners = new Map<string, number>();
  const autos = claims.flatMap((claim, index) => claim.match === "auto" && claim.itemId && !taken.has(claim.itemId) ? [{ index, claim }] : [])
    .sort((a, b) => b.claim.confidence - a.claim.confidence || a.index - b.index);
  for (const { index, claim } of autos) if (!winners.has(claim.itemId!)) winners.set(claim.itemId!, index);
  return claims.map((claim, index) => {
    if (claim.match === "auto" && claim.itemId && winners.get(claim.itemId) === index) return { ...claim, candidates: [claim.itemId, ...claim.candidates.filter((id) => id !== claim.itemId && !winners.has(id))] };
    if (claim.match === "auto" && claim.itemId) return { match: "suggested", itemId: claim.itemId, candidates: [claim.itemId, ...claim.candidates.filter((id) => id !== claim.itemId)], confidence: claim.confidence, reason: "extra_photo" };
    // A suggestion keeps all its candidates (the owner can still use one that has a photo); one for an item that has a photo is marked as its extra photo.
    const wanted = claim.match === "none" ? undefined : claim.itemId ?? claim.candidates[0];
    if (!wanted) return { match: "none", candidates: claim.candidates, confidence: claim.confidence };
    const owned = winners.has(wanted) || taken.has(wanted);
    return { match: "suggested", itemId: wanted, candidates: [wanted, ...claim.candidates.filter((id) => id !== wanted)], confidence: claim.confidence, ...(owned ? { reason: "extra_photo" as const } : {}) };
  });
}
