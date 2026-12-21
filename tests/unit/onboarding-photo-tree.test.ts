// Covers the description fallback's matching (onboarding/photo-tree.ts matchDescription): the option whose own words the description mentions, only when exactly one option has such words in it;
// a level where "none of these" leads only softly still offers the best group's items as candidates; and the second opinion's answer parser (bot/openrouter-parse.ts parsePhotoChoice).
import { describe, expect, it } from "vitest";
import { matchDescription, resolveTree, levelQuestion } from "../../workers/phase1-foundation/src/onboarding/photo-tree";
import type { PhotoNode } from "../../workers/phase1-foundation/src/onboarding/photo-groups";
import { parsePhotoChoice } from "../../workers/phase1-foundation/src/bot/openrouter-parse";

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

describe("a level where none of these leads", () => {
  const item = (id: string): PhotoNode => ({ kind: "item", id, label: id, short: id });
  const tree: PhotoNode[] = [{ kind: "group", id: "g1", label: "Cakes", short: "Cakes", children: [item("a"), item("b")] }, { kind: "group", id: "g2", label: "Drinks", short: "Drinks", children: [item("c"), item("d")] }];
  const walk = (ranked: Array<[string, number]>) => {
    const question = levelQuestion(tree, "menu item");
    const answer = { questionId: question.id, ranked: ranked.map(([optionId, confidence]) => ({ optionId, confidence })) };
    return resolveTree(tree, question, answer, { photo: async (questions) => questions.map((entry) => ({ questionId: entry.id, ranked: [{ optionId: "item:a", confidence: 0.4 }, { optionId: "item:b", confidence: 0.3 }] })) }, "menu item");
  };

  it("under 0.6 goes on into the best real group only to offer its items as candidates (never a suggestion)", async () => {
    const outcome = await walk([["none", 0.5], ["group:g1", 0.4], ["group:g2", 0.05]]);
    expect(outcome).toMatchObject({ kind: "suggest", ids: ["a", "b"] });
    expect(outcome.kind === "suggest" && (outcome.best?.confidence ?? 0) < 0.5).toBe(true);
  });

  it("at 0.6 or more is a plain rejection with no candidates", async () => {
    const outcome = await walk([["none", 0.65], ["group:g1", 0.25]]);
    expect(outcome).toMatchObject({ kind: "suggest", ids: [] });
    // "none of these" with a clear lead (0.7 or more, three times the runner-up) is decided: no match
    expect(await walk([["none", 0.7], ["group:g1", 0.2]])).toEqual({ kind: "none" });
  });
});

describe("the second opinion's answer", () => {
  it("is the chosen position and the confidence, 0 meaning none of the options", () => {
    expect(parsePhotoChoice({ choice: 2, confidence: 0.9 }, 3)).toEqual({ index: 1, confidence: 0.9 });
    expect(parsePhotoChoice({ choice: 0, confidence: 0.8 }, 3)).toEqual({ index: null, confidence: 0.8 });
  });

  it("is unusable when the choice is outside the list or not a whole number, and a missing confidence counts as none", () => {
    expect(parsePhotoChoice({ choice: 4, confidence: 0.9 }, 3)).toBeNull();
    expect(parsePhotoChoice({ choice: 1.5, confidence: 0.9 }, 3)).toBeNull();
    expect(parsePhotoChoice({ choice: "1" }, 3)).toBeNull();
    expect(parsePhotoChoice(null, 3)).toBeNull();
    expect(parsePhotoChoice({ choice: 1 }, 3)).toEqual({ index: 0, confidence: 0 });
  });
});
