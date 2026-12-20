// Covers the description fallback's matching (onboarding/photo-tree.ts matchDescription): the option whose own words the description mentions, only when exactly one option has such words in it.
import { describe, expect, it } from "vitest";
import { matchDescription } from "../../workers/phase1-foundation/src/onboarding/photo-tree";

const options = [{ id: "a", text: "Nutella Waffle" }, { id: "b", text: "Lotus Waffle" }, { id: "c", text: "Strawberry Waffle" }];

describe("matching a photo's description to 2 or 3 labels", () => {
  it("picks the one option whose own word (not the shared 'waffle') is in the description, also by a plain-words alias", () => {
    expect(matchDescription("A waffle topped with fresh strawberries and cream", options)).toBe("c");
    expect(matchDescription("A waffle with a chocolate hazelnut spread", options)).toBe("a");
    expect(matchDescription("Waffle with biscoff crumbs", options)).toBe("b");
  });

  it("says nothing when no own word is mentioned or when two options' words are", () => {
    expect(matchDescription("A golden waffle on a plate", options)).toBeNull();
    expect(matchDescription("A waffle with strawberries and hazelnut spread", options)).toBeNull();
  });
});
