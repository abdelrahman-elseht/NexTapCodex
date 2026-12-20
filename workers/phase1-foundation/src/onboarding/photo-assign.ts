// Owns giving a batch's photos their items once every photo is matched (workflow 1.6): no item gets two photos, the stronger match wins (greedy by confidence),
// an item that already has a photo in the draft is never filled automatically, and a photo that loses (or whose pick is gone) falls back to its next
// candidate as a suggestion, or to none. Pure; excludes asking the models (product-photos.ts, photo-tree.ts).

/** One photo's match as ids: `candidates` best first (the `itemId` first when there is one); `confidence` ranks claims on the same item. */
export interface Claim { match: "auto" | "suggested" | "none"; itemId?: string | undefined; candidates: string[]; confidence: number }

/** `taken`: items that already hold a photo in the draft (earlier batches). The owner replaces one by confirming a suggestion or with "change". */
export function assignBatch(claims: readonly Claim[], taken: ReadonlySet<string>): Claim[] {
  const winners = new Map<string, number>();
  const autos = claims.flatMap((claim, index) => claim.match === "auto" && claim.itemId && !taken.has(claim.itemId) ? [{ index, claim }] : [])
    .sort((a, b) => b.claim.confidence - a.claim.confidence || a.index - b.index);
  for (const { index, claim } of autos) if (!winners.has(claim.itemId!)) winners.set(claim.itemId!, index);
  return claims.map((claim, index) => {
    if (claim.match === "auto" && claim.itemId && winners.get(claim.itemId) === index) return { ...claim, candidates: [claim.itemId, ...claim.candidates.filter((id) => id !== claim.itemId && !winners.has(id))] };
    const candidates = claim.candidates.filter((id) => !winners.has(id));
    const wanted = claim.match === "none" ? undefined : claim.itemId && candidates.includes(claim.itemId) ? claim.itemId : candidates[0];
    if (!wanted) return { match: "none", candidates, confidence: claim.confidence };
    return { match: "suggested", itemId: wanted, candidates: [wanted, ...candidates.filter((id) => id !== wanted)], confidence: claim.confidence };
  });
}
