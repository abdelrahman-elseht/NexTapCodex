// Covers giving a batch's photos their items (onboarding/photo-assign.ts): no item twice, the stronger match wins, a loser (or a photo for an item that already holds one in
// the draft) is suggested for the same item as an extra photo, never auto, and a suggestion for an item that has a photo is marked the same way.
import { describe, expect, it } from "vitest";
import { assignBatch, type Claim } from "../../workers/phase1-foundation/src/onboarding/photo-assign";

const auto = (itemId: string, confidence: number, ...more: string[]): Claim => ({ match: "auto", itemId, candidates: [itemId, ...more], confidence });
const suggested = (itemId: string, ...more: string[]): Claim => ({ match: "suggested", itemId, candidates: [itemId, ...more], confidence: 0.6 });

describe("one photo per item", () => {
  it("keeps every photo that has its own item", () => {
    expect(assignBatch([auto("a", 0.9), auto("b", 0.8)], new Set()).map((claim) => [claim.match, claim.itemId])).toEqual([["auto", "a"], ["auto", "b"]]);
  });

  it("gives a contested item's main photo to the stronger match; the other decided photo stays on it as a more photo (owner request 2026-12-21)", () => {
    const out = assignBatch([auto("a", 0.8, "b"), auto("a", 0.95), auto("c", 0.7, "a")], new Set());
    expect(out.map((claim) => [claim.match, claim.itemId, claim.reason])).toEqual([["auto", "a", "extra_photo"], ["auto", "a", undefined], ["auto", "c", undefined]]);
    expect(out[0]!.candidates).toEqual(["a", "b"]);
  });

  it("keeps at most two more photos per item a batch, the strongest; the rest are suggested extras", () => {
    const out = assignBatch([auto("a", 0.99), auto("a", 0.8), auto("a", 0.95), auto("a", 0.9)], new Set());
    expect(out.map((claim) => [claim.match, claim.reason])).toEqual([["auto", undefined], ["suggested", "extra_photo"], ["auto", "extra_photo"], ["auto", "extra_photo"]]);
  });

  it("an earlier batch's item is taken: its decided photo is a more photo for it, never a new main photo", () => {
    expect(assignBatch([auto("a", 0.99, "b")], new Set(["a"]))[0]).toMatchObject({ match: "auto", itemId: "a", reason: "extra_photo", candidates: ["a", "b"] });
  });

  it("services cards and branches hold one photo: a second decided photo is only suggested", () => {
    const out = assignBatch([auto("a", 0.95), auto("a", 0.9)], new Set(), false);
    expect(out.map((claim) => [claim.match, claim.reason])).toEqual([["auto", undefined], ["suggested", "extra_photo"]]);
    expect(assignBatch([auto("a", 0.99)], new Set(["a"]), false)[0]).toMatchObject({ match: "suggested", reason: "extra_photo" });
  });

  it("a suggestion for an item that has a photo (in this batch or the draft) is marked as an extra photo and keeps all its candidates; others are left alone", () => {
    const out = assignBatch([auto("a", 0.9), suggested("a", "b", "c"), suggested("b", "c"), suggested("t", "u")], new Set(["t"]));
    expect(out[1]).toMatchObject({ match: "suggested", itemId: "a", reason: "extra_photo", candidates: ["a", "b", "c"] });
    expect(out[2]).toMatchObject({ match: "suggested", itemId: "b", candidates: ["b", "c"] });
    expect(out[2]!.reason).toBeUndefined();
    expect(out[3]).toMatchObject({ itemId: "t", reason: "extra_photo" });
  });

  it("leaves a none as none and keeps its candidates", () => {
    const out = assignBatch([auto("a", 0.9), { match: "none", candidates: ["a", "b"], confidence: 0 }], new Set());
    expect(out[1]).toMatchObject({ match: "none", candidates: ["a", "b"] });
  });
});
