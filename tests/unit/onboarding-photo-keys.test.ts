// Covers the look-alike questions (onboarding/photo-keys.ts, photo-key-round.ts; owner decision 2026-12-21): the model's sets are validated strictly, d1's decided answers rule items
// out, one item left is the photo's pick, and the batch places it only when GLM's second opinion names it too; nothing is forced when the answers leave more than one or none.
import { beforeEach, describe, expect, it } from "vitest";
import { clearKeyCache, keyQuestions, sectionKeys, survivors, validateKeys, UNCLEAR } from "../../workers/phase1-foundation/src/onboarding/photo-keys";
import { clearGroupCache } from "../../workers/phase1-foundation/src/onboarding/photo-groups";
import { matchProductPhotos, type PhotoModels } from "../../workers/phase1-foundation/src/onboarding/product-photos";
import type { LoadedTarget } from "../../workers/phase1-foundation/src/onboarding/photo-targets";
import type { ClosedAnswer, DecisionInput } from "../../workers/phase1-foundation/src/bot/models";

const items = ["Blueberry San Sebastian", "Kinder San Sebastian", "Lotus San Sebastian", "Chocolate Muffin", "Vanilla Muffin", "Tiramisu"].map((en, index) => ({ id: `b${index + 1}`, label: en, en }));
const sets = { sets: [{ items: ["i1", "i2", "i3"], questions: [
  { q: "What colour is the topping?", options: [{ label: "purple or blue", items: ["i1"] }, { label: "brown", items: ["i2", "i3"] }] },
  { q: "Is there a biscuit on top?", options: [{ label: "yes", items: ["i3"] }, { label: "no", items: ["i1", "i2"] }] },
] }] };

describe("look-alike sets (validation)", () => {
  it("maps item numbers to ids, keeps an item no answer names in every answer, and drops what is outside the shape", () => {
    const valid = validateKeys({ sets: [...sets.sets,
      { items: ["i2", "i4"], questions: [{ q: "x", options: [{ label: "a", items: ["i2"] }, { label: "b", items: ["i4"] }] }] }, // i2 is already in a set
      { items: ["i4", "i5"], questions: [{ q: "Same for both?", options: [{ label: "a", items: ["i4", "i5"] }, { label: "b", items: ["i4", "i5"] }] }] }, // splits nothing
      { items: ["i4", "i5", "i99"], questions: [{ q: "Frosting colour?", options: [{ label: "dark", items: ["i4"] }, { label: "light", items: ["i5", "i77"] }] }] },
      { items: ["i6"], questions: [] }] }, items);
    expect(valid.map((set) => set.items)).toEqual([["b1", "b2", "b3"], ["b4", "b5"]]);
    expect(valid[1]!.questions[0]!.options.map((option) => option.items)).toEqual([["b4"], ["b5"]]);
    const partial = validateKeys({ sets: [{ items: ["i1", "i2", "i3"], questions: [{ q: "Biscuit?", options: [{ label: "yes", items: ["i3"] }, { label: "no", items: ["i1"] }] }] }] }, items);
    // Kinder (i2) was named under no answer, so neither answer rules it out
    expect(partial[0]!.questions[0]!.options.map((option) => option.items)).toEqual([["b3", "b2"], ["b1", "b2"]]);
    expect(validateKeys(null, items)).toEqual([]);
    expect(validateKeys({ sets: [{ items: ["i1", "i2"], questions: [{ q: "<b>x</b>", options: [{ label: "a", items: ["i1"] }, { label: "b", items: ["i2"] }] }] }] }, items)).toEqual([]);
  });

  it("rules out only by decided answers; cannot tell rules nothing out", () => {
    const [set] = validateKeys(sets, items);
    const questions = keyQuestions(set!);
    expect(questions[0]!.options.map((option) => option.id)).toEqual(["a0", "a1", UNCLEAR]);
    expect(survivors(set!, new Map([[questions[0]!.id, "a1"], [questions[1]!.id, "a1"]]))).toEqual(["b2"]);
    expect(survivors(set!, new Map([[questions[0]!.id, "a1"], [questions[1]!.id, null]]))).toEqual(["b2", "b3"]);
    expect(survivors(set!, new Map([[questions[0]!.id, UNCLEAR]]))).toEqual(["b1", "b2", "b3"]);
  });

  it("asks the model once per section and reuses the stored answer", async () => {
    clearKeyCache();
    let calls = 0;
    const store = new Map<string, string>();
    const kept = { get: async (key: string) => store.get(key) ?? null, put: async (key: string, value: string) => { store.set(key, value); } };
    const vision = { writeLookalikeKeys: async () => { calls += 1; return sets; } };
    expect((await sectionKeys(items, vision, kept)).length).toBe(1);
    clearKeyCache();
    expect((await sectionKeys(items, vision, kept)).length).toBe(1);
    expect(calls).toBe(1);
  });
});

describe("look-alike round in the photo batch", () => {
  beforeEach(() => { clearGroupCache(); clearKeyCache(); });
  const answer = (questionId: string, ...ranked: Array<[string, number]>): ClosedAnswer => ({ questionId, ranked: ranked.map(([optionId, confidence]) => ({ optionId, confidence })) });
  const loaded: LoadedTarget = { kind: "catalog", categoryId: "cakes", menu: { items: items.map((item) => ({ id: item.id, title: { en: item.en }, priceMinor: 1000, sectionIds: ["cakes"] })), sections: [] } };
  const run = async (keyAnswers: ClosedAnswer[], glm: { id: string | null; confidence: number } | null, target: LoadedTarget = loaded) => {
    const asked: string[][] = [], labels: string[][] = [], keyInputs: unknown[] = [];
    const vision: NonNullable<PhotoModels["vision"]> = { groupMenuItems: async () => null, describePhoto: async () => null, writeLookalikeKeys: async (input) => { keyInputs.push(input); return sets; },
      choosePhotoItem: async (_image, options) => { asked.push(options.map((option) => option.id)); labels.push(options.map((option) => option.label)); return glm; } };
    const decision = { classify: async (input: DecisionInput): Promise<ClosedAnswer[]> => {
      const first = input.questions[0]!.id;
      if (first === "guard") return [answer("guard", ["clean", 0.98]), answer("kind", ["item", 0.95]), answer("quality", ["clear", 0.95]), answer("pick", ["group:r1", 0.7], ["none", 0.3])];
      if (first.startsWith("key:")) return keyAnswers;
      if (first === "pick:r1") return [answer("pick:r1", ["item:b1", 0.5], ["item:b2", 0.4], ["item:b3", 0.05])];
      return [];
    } };
    const result = await matchProductPhotos({ decision, vision, lookalikes: true }, { images: [{ id: "p", name: "p.jpg", mimeType: "image/jpeg", bytes: new TextEncoder().encode("p").buffer as ArrayBuffer }], target: { kind: "catalog", categoryId: "cakes" }, loaded: target });
    return { photo: result.photos[0]!, asked, labels, keyInputs };
  };
  const decided = [answer("key:s0:k0", ["a1", 0.95], ["a0", 0.03]), answer("key:s0:k1", ["a1", 0.93], ["a0", 0.04])];

  it("places the one item the answers leave when GLM names it at 0.8 or more", async () => {
    const { photo, asked } = await run(decided, { id: "b2", confidence: 0.85 });
    expect(photo).toMatchObject({ match: "auto", itemId: "b2" });
    expect(asked[0]![0]).toBe("b2");
  });

  it("leaves it a suggestion when GLM names another item or is unsure", async () => {
    expect((await run(decided, { id: "b3", confidence: 0.95 })).photo).toMatchObject({ match: "suggested", itemId: "b2" });
    expect((await run(decided, { id: "b2", confidence: 0.6 })).photo).toMatchObject({ match: "suggested", itemId: "b2" });
  });

  it("forces nothing when the answers leave two items or are not decided", async () => {
    const unsure = [answer("key:s0:k0", ["a1", 0.6], ["a0", 0.4]), answer("key:s0:k1", ["a1", 0.5], ["a0", 0.5])];
    const { photo, asked } = await run(unsure, { id: "b1", confidence: 0.85 }); // under the usual 0.9: only a key pick or a decided last level lowers the bar
    expect(photo.match).not.toBe("auto");
    expect(asked.length).toBeLessThanOrEqual(1);
  });

  it("gives the menu's description to the look-alike questions and to GLM's options", async () => {
    const described = { ...loaded, menu: { ...loaded.menu, items: loaded.menu.items.map((item) => item.id === "b2" ? { ...item, description: { en: "Kinder chocolate sauce and Kinder bar on top" } } : item) } } as LoadedTarget;
    const { labels, keyInputs } = await run(decided, { id: "b2", confidence: 0.85 }, described);
    expect(JSON.stringify(keyInputs[0])).toContain("Kinder bar on top");
    expect(labels[0]![0]).toBe("Kinder San Sebastian: Kinder chocolate sauce and Kinder bar on top");
  });

  it("puts a photo d1 barely leaned on to GLM when the look-alike answers left two items, and places it only on the one d1 ranked first, at 0.85 or more", async () => {
    // the walk leans under 0.3 (pick:r1 at 0.7 times b1 0.3); the brown topping rules out b1 only, leaving b2 and b3
    const weakWalk = [answer("key:s0:k0", ["a1", 0.95], ["a0", 0.03]), answer("key:s0:k1", ["a0", 0.5], ["a1", 0.5])];
    const base = { ...loaded, menu: { ...loaded.menu } } as LoadedTarget;
    const placed = await runWeak(weakWalk, { id: "b2", confidence: 0.9 }, base);
    expect(placed.photo).toMatchObject({ match: "auto", itemId: "b2" });
    expect(placed.asked[0]!.slice(0, 2)).toEqual(["b2", "b3"]);
    expect((await runWeak(weakWalk, { id: "b3", confidence: 0.95 }, base)).photo.match).not.toBe("auto");
    expect((await runWeak(weakWalk, { id: "b2", confidence: 0.8 }, base)).photo.match).not.toBe("auto");
  });
  const runWeak = async (keyAnswers: ClosedAnswer[], glm: { id: string | null; confidence: number } | null, target: LoadedTarget) => {
    const asked: string[][] = [];
    const vision: NonNullable<PhotoModels["vision"]> = { groupMenuItems: async () => null, describePhoto: async () => null, writeLookalikeKeys: async () => sets,
      choosePhotoItem: async (_image, options) => { asked.push(options.map((option) => option.id)); return glm; } };
    const decision = { classify: async (input: DecisionInput): Promise<ClosedAnswer[]> => {
      const first = input.questions[0]!.id;
      if (first === "guard") return [answer("guard", ["clean", 0.98]), answer("kind", ["item", 0.95]), answer("quality", ["clear", 0.95]), answer("pick", ["group:r1", 0.7], ["none", 0.3])];
      if (first.startsWith("key:")) return keyAnswers;
      if (first === "pick:r1") return [answer("pick:r1", ["item:b2", 0.3], ["item:b3", 0.28], ["item:b1", 0.27])];
      return [];
    } };
    const result = await matchProductPhotos({ decision, vision, lookalikes: true }, { images: [{ id: "p", name: "p.jpg", mimeType: "image/jpeg", bytes: new TextEncoder().encode("p").buffer as ArrayBuffer }], target: { kind: "catalog", categoryId: "cakes" }, loaded: target });
    return { photo: result.photos[0]!, asked };
  };
});
