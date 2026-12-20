// Covers giving a batch's photos their items (onboarding/photo-assign.ts): no item twice, the stronger match wins, a loser falls back to its next candidate
// or to none, an item that already holds a photo is never filled automatically, and suggestions never offer an item an auto photo took.
import { describe, expect, it } from "vitest";
import { assignBatch, type Claim } from "../../workers/phase1-foundation/src/onboarding/photo-assign";

const auto = (itemId: string, confidence: number, ...more: string[]): Claim => ({ match: "auto", itemId, candidates: [itemId, ...more], confidence });
const suggested = (itemId: string, ...more: string[]): Claim => ({ match: "suggested", itemId, candidates: [itemId, ...more], confidence: 0.6 });

describe("one photo per item", () => {
  it("keeps every photo that has its own item", () => {
    expect(assignBatch([auto("a", 0.9), auto("b", 0.8)], new Set()).map((claim) => [claim.match, claim.itemId])).toEqual([["auto", "a"], ["auto", "b"]]);
  });

  it("gives a contested item to the stronger photo; the other falls to its next candidate as a suggestion, or to none", () => {
    const out = assignBatch([auto("a", 0.8, "b"), auto("a", 0.95), auto("c", 0.7, "a")], new Set());
    expect(out.map((claim) => [claim.match, claim.itemId])).toEqual([["suggested", "b"], ["auto", "a"], ["auto", "c"]]);
    const lonely = assignBatch([auto("a", 0.5), auto("a", 0.9)], new Set());
    expect(lonely[0]).toMatchObject({ match: "none", candidates: [] });
  });

  it("an earlier batch's item is taken: its photo is a suggestion, never auto", () => {
    expect(assignBatch([auto("a", 0.99, "b")], new Set(["a"]))[0]).toMatchObject({ match: "suggested", itemId: "a" });
  });

  it("a suggestion never offers an item an auto photo took, and moves to its next candidate", () => {
    const out = assignBatch([auto("a", 0.9), suggested("a", "b", "c")], new Set());
    expect(out[1]).toMatchObject({ match: "suggested", itemId: "b", candidates: ["b", "c"] });
    expect(assignBatch([auto("a", 0.9), suggested("a")], new Set())[1]).toMatchObject({ match: "none" });
  });

  it("leaves a none as none and keeps its candidates (minus taken ones)", () => {
    const out = assignBatch([auto("a", 0.9), { match: "none", candidates: ["a", "b"], confidence: 0 }], new Set());
    expect(out[1]).toMatchObject({ match: "none", candidates: ["b"] });
  });
});
