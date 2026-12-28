// Covers a photo uploaded into one menu category (onboarding/photo-flat.ts through product-photos.ts): look 1 asks every item of the category in a shuffled
// order with the guard, kind and quality, and each merged item's flavour, in one call; look 2 asks look 1's top 5 plus "none of these" in another order;
// auto only when both looks name the same item and look 2 gives it 0.85 or more with a 0.3 lead; "none of these" at 0.5 or more rejects; anything else is a
// one-tap choice of the close items, the top pick first; a flavour is tagged only at its tight gate and is otherwise only pre-selected for the owner.
import { describe, expect, it } from "vitest";
import { decideFlat, finishFlat, lookOne, shuffled } from "../../workers/phase1-foundation/src/onboarding/photo-flat";
import { matchProductPhotos } from "../../workers/phase1-foundation/src/onboarding/product-photos";
import type { LoadedTarget } from "../../workers/phase1-foundation/src/onboarding/photo-targets";
import type { ClosedAnswer, DecisionInput, DecisionModel } from "../../workers/phase1-foundation/src/bot/models";

const answer = (questionId: string, ...ranked: Array<[string, number]>): ClosedAnswer => ({ questionId, ranked: ranked.map(([optionId, confidence]) => ({ optionId, confidence })) });
const photo = (id: string) => ({ id, name: `${id}.jpg`, mimeType: "image/jpeg", bytes: new TextEncoder().encode(id).buffer as ArrayBuffer });
const shows = (kind = "item") => [answer("guard", ["clean", 0.98]), answer("kind", [kind, 0.95]), answer("quality", ["clear", 0.95])];
const flavour = { id: "flavour", title: { en: "Flavour" }, selection: "single", required: true, values: [{ label: { en: "Nutella" } }, { label: { en: "Strawberry" }, priceMinorDelta: 500 }] };
const items = [
  { id: "w", title: { en: "Waffle" }, priceMinor: 8500, sectionIds: ["s"], options: [flavour] },
  ...["Cheese Cake", "San Sebastian", "Honey Cake", "Tiramisu", "Brownie", "Muffin"].map((en, index) => ({ id: `c${index}`, title: { en }, priceMinor: 1000, sectionIds: ["s"] })),
];
const loaded: LoadedTarget = { kind: "catalog", categoryId: "s", sectionTitle: "Desserts", menu: { items, sections: [] } };
const qids = (call: DecisionInput) => call.questions.map((question) => question.id);

function run(look1: ClosedAnswer[], look2: ClosedAnswer[] | Error, images = [photo("p")], kind = "item") {
  const calls: DecisionInput[] = [];
  const decision: DecisionModel = { classify: async (input) => { calls.push(input); if (qids(input)[0] === "guard") return [...shows(kind), ...look1]; if (look2 instanceof Error) throw look2; return look2; } };
  return matchProductPhotos({ decision, vision: { sameDish: async () => ({ same: true, confidence: 0.95 }) } }, { images, target: { kind: "catalog", categoryId: "s" }, loaded }).then((result) => ({ calls, result }));
}

describe("one-category photo matching: two looks over the names", () => {
  it("asks the guard, kind, quality, every item and the flavour in one call, then look 2 over look 1's top 5 plus none; no walk, no GLM", async () => {
    const { calls, result } = await run([answer("item", ["c0", 0.7], ["c1", 0.2], ["c2", 0.05], ["c3", 0.03], ["c4", 0.01], ["c5", 0.01])], [answer("item2", ["c0", 0.92], ["c1", 0.05])]);
    expect(calls.map(qids)).toEqual([["guard", "kind", "quality", "item", "flavour:w"], ["item2"]]);
    expect(calls[0]!.questions[3]!.options.map((option) => option.id).sort()).toEqual(["c0", "c1", "c2", "c3", "c4", "c5", "w"]);
    expect(calls[0]!.questions[3]!.prompt).toContain("Desserts");
    expect(calls[1]!.questions[0]!.options.map((option) => option.id).sort()).toEqual(["c0", "c1", "c2", "c3", "c4", "none"]);
    expect(result.photos[0]).toMatchObject({ match: "auto", itemId: "c0" });
  });

  it("places only when both looks agree, look 2 at 0.85 or more and 0.3 ahead; otherwise the top pick is a suggestion with 3 buttons", async () => {
    const look1 = [answer("item", ["c0", 0.6], ["c1", 0.35])];
    expect((await run(look1, [answer("item2", ["c0", 0.84], ["c1", 0.1])])).result.photos[0]).toMatchObject({ match: "suggested", itemId: "c0" });
    expect((await run(look1, [answer("item2", ["c0", 0.86], ["c1", 0.6])])).result.photos[0]).toMatchObject({ match: "suggested", itemId: "c0" });
    // look 2 sure of another item than look 1: not placed
    const disagree = (await run(look1, [answer("item2", ["c1", 0.95], ["c0", 0.03])])).result.photos[0]!;
    expect(disagree).toMatchObject({ match: "suggested", itemId: "c1" });
    // the two the looks ranked, then the category's next item, so there are always 3 to tap (browser check 2026-12-22: 0 or 1 showed)
    expect(disagree.candidates.map((candidate) => candidate.id)).toEqual(["c1", "c0", "w"]);
    const torn = (await run(look1, [answer("item2", ["c0", 0.5], ["c1", 0.4], ["c2", 0.06], ["none", 0.04])])).result.photos[0]!;
    // always 3 buttons, with no cut relative to the top (owner decision 2026-12-21: the cut hid the right item on 5 photos)
    expect(torn.candidates.map((candidate) => candidate.id)).toEqual(["c0", "c1", "c2"]);
    const sure = (await run([answer("item", ["c0", 0.6], ["c1", 0.3], ["c2", 0.05])], [answer("item2", ["c1", 0.97], ["c0", 0.01])])).result.photos[0]!;
    expect(sure.candidates.map((candidate) => candidate.id)).toEqual(["c1", "c0", "c2"]);
  });

  it("rejects when look 2's \"none of these\" leads at 0.5 or more, keeping the close items to tap; a menu page or place is never matched", async () => {
    const none = (await run([answer("item", ["c0", 0.5], ["c1", 0.3])], [answer("item2", ["none", 0.7], ["c0", 0.2], ["c1", 0.1])])).result.photos[0]!;
    expect(none).toMatchObject({ match: "none" });
    expect(none.candidates.map((candidate) => candidate.id)).toEqual(["c0", "c1", "w"]);
    // a photo the model ranked no item for still gets 3 of the category's items to tap
    const blank = (await run([answer("item", ["none", 0.9])], [answer("item2", ["none", 0.9])])).result.photos[0]!;
    expect(blank.candidates).toHaveLength(3);
    const place = await run([answer("item", ["c0", 0.9])], [answer("item2", ["c0", 0.95])], [photo("p")], "place");
    expect(place.calls).toHaveLength(1);
    expect(place.result.photos[0]).toMatchObject({ match: "none", kind: "place" });
  });

  it("a second photo of an item that passes the same gate goes on it as a more photo with no same-dish check (owner decision 2026-12-21)", async () => {
    let asked = 0;
    const decision: DecisionModel = { classify: async (input) => qids(input)[0] === "guard" ? [...shows(), answer("item", ["c0", 0.9])] : [answer("item2", ["c0", 0.95], ["c1", 0.02])] };
    const result = await matchProductPhotos({ decision, vision: { sameDish: async () => { asked += 1; return { same: false, confidence: 0.9 }; } } }, { images: [photo("p1"), photo("p2")], target: { kind: "catalog", categoryId: "s" }, loaded });
    expect(result.photos.map((entry) => [entry.match, entry.itemId, entry.reason])).toEqual([["auto", "c0", undefined], ["auto", "c0", "extra_photo"]]);
    expect(asked).toBe(0);
  });

  it("when look 2 fails, look 1 alone only suggests", async () => {
    const { result } = await run([answer("item", ["c0", 0.95], ["c1", 0.02])], new Error("boom"));
    expect(result.photos[0]!.match).not.toBe("auto");
  });

  it("a flavour is tagged only at its tight gate; otherwise the likeliest flavour is only pre-selected for the owner", async () => {
    const look2 = [answer("item2", ["w", 0.95], ["c0", 0.02])];
    const sure = (await run([answer("item", ["w", 0.9]), answer("flavour:w", ["flavour:1", 0.95], ["cannot_tell", 0.03])], look2)).result.photos[0]!;
    expect(sure).toMatchObject({ match: "auto", itemId: "w", choice: 1, flavourGuess: 1 });
    const unsure = (await run([answer("item", ["w", 0.9]), answer("flavour:w", ["flavour:0", 0.6], ["flavour:1", 0.3])], look2)).result.photos[0]!;
    expect(unsure).toMatchObject({ match: "auto", itemId: "w", flavourGuess: 0 });
    expect(unsure.choice).toBeUndefined();
  });

  it("decides from the rankings alone (pure), and the option order is shuffled per photo but repeatable", () => {
    expect(decideFlat([{ optionId: "a", confidence: 0.9 }], [{ optionId: "a", confidence: 0.9 }, { optionId: "b", confidence: 0.05 }])).toMatchObject({ match: "auto", itemId: "a" });
    expect(decideFlat([], [])).toMatchObject({ match: "none", candidates: [] });
    expect(shuffled(["a", "b", "c", "d", "e"], "p1")).toEqual(shuffled(["a", "b", "c", "d", "e"], "p1"));
    expect(new Set(["p1", "p2", "p3", "p4"].map((salt) => shuffled(["a", "b", "c", "d", "e"], salt).join(""))).size).toBeGreaterThan(1);
  });
});

describe("one-category photo matching: items the photos are expected to show", () => {
  const list = Array.from({ length: 12 }, (_, index) => ({ id: `i${index}`, label: `Item ${index}` }));
  const expected = new Set(["i6", "i7", "i8", "i9", "i10", "i11"]);
  const options = (question: { options: Array<{ id: string }> }) => question.options.map((option) => option.id);

  it("lists them first in look 1, over the same whole category", () => {
    const [plain] = lookOne(list, "Food", "p", new Map());
    const [first] = lookOne(list, "Food", "p", new Map(), expected);
    expect(options(first!).slice(0, 6).every((id) => expected.has(id))).toBe(true);
    expect([...options(first!)].sort()).toEqual([...options(plain!)].sort());
    expect(options(lookOne(list, "Food", "p", new Map(), new Set())[0]!)).toEqual(options(plain!));
  });

  it("gives them four of look 2's places and keeps the best of the rest, in the same one call", async () => {
    // look 1 likes the other items best
    const look1 = [answer("item", ...list.map((item, index): [string, number] => [item.id, 0.5 - index * 0.04]))];
    const asked: string[][] = [];
    const ask = async (questions: Array<{ options: Array<{ id: string }> }>) => { asked.push(options(questions[0]!)); return []; };
    await finishFlat(list, "Food", "p", [], look1, ask, expected);
    await finishFlat(list, "Food", "p", [], look1, ask);
    expect(asked[0]!.sort()).toEqual(["i0", "i6", "i7", "i8", "i9", "none"]);
    expect(asked[1]!.sort()).toEqual(["i0", "i1", "i2", "i3", "i4", "none"]);
    expect(asked).toHaveLength(2);
  });
});
