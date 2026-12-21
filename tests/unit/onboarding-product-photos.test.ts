// Covers the photo step (onboarding/product-photos.ts) with stand-in models and already-loaded targets: a category's items are asked as a tree of small questions
// (never more than 6 options): call 1 holds the guard, kind, quality and the top question, later calls one level each inside the picked group; decided at every level
// is auto, an undecided level falls back to the description (GLM) and then only suggests; the elimination round re-asks undecided photos over the items nobody has taken
// (1 left, 2 to 4 left, none left) and only suggests; the second opinion (GLM, the same closed choice) turns a suggestion into auto only when it picks the same item with confidence; a photo for an item that already has one is a suggested extra photo; the file name is never used; the whole catalog asks the section
// first; a refused or unsure guard matches nothing; a menu page or place photo is not an item's; services, branches and the gallery; nothing is saved.
import { beforeEach, describe, expect, it } from "vitest";
import { matchProductPhotos, type PhotoModels } from "../../workers/phase1-foundation/src/onboarding/product-photos";
import { clearGroupCache } from "../../workers/phase1-foundation/src/onboarding/photo-groups";
import { samePairs } from "../../workers/phase1-foundation/src/onboarding/photo-key-round";
import type { LoadedTarget } from "../../workers/phase1-foundation/src/onboarding/photo-targets";
import { ImageTooLargeError, ModelUnavailableError, type ClosedAnswer, type DecisionInput, type DecisionModel } from "../../workers/phase1-foundation/src/bot/models";

const answer = (questionId: string, ...ranked: Array<[string, number]>): ClosedAnswer => ({ questionId, ranked: ranked.map(([optionId, confidence]) => ({ optionId, confidence })) });
const photo = (id: string, name = `${id}.jpg`) => ({ id, name, mimeType: "image/jpeg", bytes: new TextEncoder().encode(id).buffer as ArrayBuffer });
const shows = (kind: string) => [answer("guard", ["clean", 0.98]), answer("kind", [kind, 0.95]), answer("quality", ["clear", 0.95])];
const ids = (call: DecisionInput) => call.questions.map((question) => question.id);
const names = ["Blueberry San Sebastian", "Kinder San Sebastian", "Lotus San Sebastian", "Chocolate Muffin", "Vanilla Muffin", "Tiramisu", "Honey Cake", "Plain Waffle"];
const bakery = names.map((en, index) => ({ id: `b${index + 1}`, title: { en }, priceMinor: 1000, sectionIds: ["bakery"] }));
const hot = [{ id: "h1", title: { en: "Latte" }, priceMinor: 1000, sectionIds: ["hot"] }, { id: "h2", title: { en: "Mocha" }, priceMinor: 1000, sectionIds: ["hot"] }];
const category: LoadedTarget = { kind: "catalog", categoryId: "bakery", menu: { items: bakery, sections: [] } };
const inCategory = { kind: "catalog" as const, categoryId: "bakery" };
const whole: LoadedTarget = { kind: "catalog", menu: { items: [...hot, ...bakery], sections: [{ id: "hot", title: { en: "Hot" } }, { id: "bakery", title: { en: "Bakery" } }] } };
/** The names' shared words group San Sebastian (r1: b1 to b3) and Muffin (r2: b4, b5); b6, b7, b8 stay single, so the stand-in model is asked only about those three. */
let described: string | null, groupCalls: number, describeCalls: number, grouped: unknown[];
/** The second opinion's stand-in: what the vision model answers for a photo (by default no usable answer), and the options each call was given. */
let opinion: (photoId: string, options: string[]) => { id: string | null; confidence: number } | null, opinions: Array<{ photo: string; options: string[] }>;
/** The more-photo check's stand-in: its answer for (own photo, more photo), and the pairs it was asked about. */
let sameAnswer: (first: string, second: string) => { same: boolean | null; confidence: number } | null, sameAsked: Array<[string, string]>;
const vision = (): NonNullable<PhotoModels["vision"]> => ({ groupMenuItems: async (items) => { groupCalls += 1; grouped = items.map((entry) => entry.id); return grouped; }, describePhoto: async () => { describeCalls += 1; return described; },
  choosePhotoItem: async (image, options) => { const photoId = Buffer.from(image.bytes).toString(); opinions.push({ photo: photoId, options: options.map((option) => option.id) }); return opinion(photoId, options.map((option) => option.id)); },
  sameDish: async (first, second) => { const pair: [string, string] = [Buffer.from(first.bytes).toString(), Buffer.from(second.bytes).toString()]; sameAsked.push(pair); return sameAnswer(...pair); } });
function run(script: (input: DecisionInput) => ClosedAnswer[], loaded: LoadedTarget = category, images = [photo("p")], target: Parameters<typeof matchProductPhotos>[1]["target"] = inCategory, withVision: PhotoModels["vision"] = vision()) {
  const calls: DecisionInput[] = [];
  const decision: DecisionModel = { classify: async (input) => { calls.push(input); return script(input); } };
  return matchProductPhotos({ decision, vision: withVision }, { images, target, loaded }).then((result) => ({ calls, result }));
}
beforeEach(() => { clearGroupCache(); opinion = () => null; opinions = []; sameAnswer = () => ({ same: true, confidence: 0.9 }); sameAsked = []; described = null; groupCalls = 0; describeCalls = 0; grouped = []; });

describe("product photos against the saved catalog", () => {
  it("asks the guard, kind, quality and the top question first, then one question per level inside the picked group, each with at most 6 options plus none", async () => {
    const { calls, result } = await run((input) => ids(input)[0] === "guard" ? [...shows("item"), answer("pick", ["group:r1", 0.94], ["none", 0.03])] : [answer("pick:r1", ["item:b2", 0.97])]);
    expect(calls.map(ids)).toEqual([["guard", "kind", "quality", "pick"], ["pick:r1"]]);
    expect(describeCalls).toBe(0);
    expect(calls.every((call) => call.image !== undefined)).toBe(true);
    expect(calls[0]!.questions[3]!.options.map((option) => option.id)).toEqual(["group:r1", "group:r2", "item:b6", "item:b7", "item:b8", "none"]);
    expect(calls[1]!.questions[0]!.options.map((option) => option.id)).toEqual(["item:b1", "item:b2", "item:b3", "cannot_tell", "none"]);
    expect(calls[0]!.questions[3]!.options[0]!.label).toContain("Blueberry San Sebastian");
    expect(result).toMatchObject({ reviewed: true, photos: [{ imageId: "p", status: "ok", kind: "item", match: "auto", itemId: "b2" }] });
    expect(result.photos[0]!.candidates.map((candidate) => candidate.id)).toEqual(expect.arrayContaining(["b1"]));
    expect(groupCalls).toBe(1);
    expect(grouped).toEqual(["b6", "b7", "b8"]);
  });

  it("is one call when the top question already names a single item (no GLM), and groups the section once for the whole batch; the second decided photo of the same item stays on it as a more photo (owner request 2026-12-21)", async () => {
    const { calls, result } = await run(() => [...shows("drink"), answer("pick", ["item:b6", 0.95])], category, [photo("p1"), photo("p2")]);
    expect(calls.map(ids)).toEqual([["guard", "kind", "quality", "pick"], ["guard", "kind", "quality", "pick"]]);
    expect(result.photos.map((entry) => [entry.match, entry.itemId, entry.kind])).toEqual([["auto", "b6", "drink"], ["auto", "b6", "drink"]]);
    expect(result.photos[1]).toMatchObject({ reason: "extra_photo" });
    expect(result.photos[0]!.reason).toBeUndefined();
    expect(describeCalls).toBe(0);
    expect(groupCalls).toBe(1);
  });

  it("never uses the file name: two photos with different names get exactly the same questions", async () => {
    const { calls } = await run(() => [...shows("item"), answer("pick", ["item:b6", 0.95])], category, [photo("p1", "IMG_1234.jpg"), photo("p2", "tiramisu.jpg")]);
    expect(JSON.stringify(calls[0]!.questions)).toBe(JSON.stringify(calls[1]!.questions));
  });

  it("an undecided level only suggests: the likeliest group, then the likeliest item below it with the confidences multiplied (0.5 or more); less is none with candidates", async () => {
    const script = (second: number) => (input: DecisionInput) => ids(input)[0] === "guard" ? [...shows("item"), answer("pick", ["group:r1", 0.65], ["none", 0.3])] : [answer("pick:r1", ["item:b1", second], ["item:b2", 0.05])];
    const suggested = await run(script(0.97));
    expect(suggested.result.photos[0]).toMatchObject({ match: "suggested", itemId: "b1" });
    expect(suggested.result.photos[0]!.candidates.map((candidate) => candidate.id)).toEqual(["b1", "b2", "b3"]);
    expect(suggested.calls.map(ids)).toEqual([["guard", "kind", "quality", "pick"], ["pick:r1"], ["left:r1"]]);
    const none = await run(script(0.35));
    expect(none.result.photos[0]).toMatchObject({ match: "none" });
    expect(none.result.photos[0]!.itemId).toBeUndefined();
    expect(none.result.photos[0]!.candidates.length).toBeGreaterThan(0);
  });

  it("an item its own level decided under an unsure level above becomes auto when GLM names it at 0.8 or more; without that decided level 0.85 is not enough (eval59 run 3)", async () => {
    const leafScript = (leafConfidence: number, runnerUp = 0.02) => (input: DecisionInput) => ids(input)[0] === "guard" ? [...shows("item"), answer("pick", ["group:r1", 0.65], ["none", 0.3])] : [answer("pick:r1", ["item:b1", leafConfidence], ["item:b2", runnerUp])];
    opinion = (_photo, options) => ({ id: options[0]!, confidence: 0.85 });
    const decided = await run(leafScript(0.97));
    expect(decided.result.photos[0]).toMatchObject({ match: "auto", itemId: "b1" });
    expect(opinions[0]!.options[0]).toBe("b1");
    opinions = [];
    const unsure = await run(leafScript(0.88, 0.45));
    expect(unsure.result.photos[0]).toMatchObject({ match: "suggested", itemId: "b1" });
    opinion = (_photo, options) => ({ id: options[1]!, confidence: 0.95 });
    const disagrees = await run(leafScript(0.97));
    expect(disagrees.result.photos[0]).toMatchObject({ match: "suggested", itemId: "b1" });
  });

  it("a second photo its own level decided for an item that already has one goes on it when the same-dish check is sure, and stays a suggestion otherwise", async () => {
    const script = (input: DecisionInput) => {
      const own = Buffer.from(input.image!.bytes).toString() === "own";
      return ids(input)[0] === "guard" ? [...shows("item"), answer("pick", own ? ["group:r1", 0.95] : ["group:r1", 0.7], ["none", own ? 0.02 : 0.3])] : [answer("pick:r1", ["item:b1", 0.97], ["item:b2", 0.01])];
    };
    const kept = await run(script, category, [photo("own"), photo("more")]);
    expect(kept.result.photos.map((entry) => [entry.match, entry.itemId, entry.reason])).toEqual([["auto", "b1", undefined], ["auto", "b1", "extra_photo"]]);
    expect(sameAsked).toEqual([["own", "more"]]);
    sameAnswer = () => ({ same: false, confidence: 0.9 });
    const held = await run(script, category, [photo("own"), photo("more")]);
    expect(held.result.photos[1]).toMatchObject({ match: "suggested", itemId: "b1", reason: "extra_photo" });
  });

  it("a second photo d1 names first at 0.8 or more for an item that already has its photo goes to the same-dish check, even when no level was decided (eval59: French Toast, Molten)", async () => {
    const script = (input: DecisionInput) => Buffer.from(input.image!.bytes).toString() === "own"
      ? [...shows("item"), answer("pick", ["item:b6", 0.95])]
      : [...shows("item"), answer("pick", ["item:b6", 0.82], ["group:r1", 0.15])];
    const { result } = await run(script, category, [photo("own"), photo("more")]);
    expect(sameAsked).toEqual([["own", "more"]]);
    expect(result.photos.map((entry) => [entry.match, entry.itemId, entry.reason])).toEqual([["auto", "b6", undefined], ["auto", "b6", "extra_photo"]]);
  });

  it("after a description pick, an item level d1 decided itself still counts as decided (the description path no longer drops it)", async () => {
    described = "A chocolate muffin with a cream swirl";
    opinion = (_photo, options) => ({ id: options[0]!, confidence: 0.82 });
    const { result } = await run((input) => ids(input)[0] === "guard" ? [...shows("item"), answer("pick", ["group:r1", 0.5], ["group:r2", 0.45])] : [answer("pick:r2", ["item:b4", 0.97], ["item:b5", 0.01])]);
    expect(result.photos[0]).toMatchObject({ match: "auto", itemId: "b4" });
  });

  it("a level gated tighter inside a group: 0.88 on a sibling is a suggestion, unless it leads clearly (0.7 or more and three times the runner-up; \"can't tell which\" is no runner-up)", async () => {
    const sibling = async (...ranked: Array<[string, number]>) => (await run((input) => ids(input)[0] === "guard" ? [...shows("item"), answer("pick", ["group:r1", 0.95])] : [answer("pick:r1", ...ranked)])).result.photos[0];
    expect(await sibling(["item:b1", 0.88], ["item:b2", 0.35])).toMatchObject({ match: "suggested", itemId: "b1" });
    expect(await sibling(["item:b1", 0.72], ["item:b2", 0.24])).toMatchObject({ match: "auto", itemId: "b1" });
    // the owner's "or four times" (0.45 against 0.1) put a Nutella waffle on Strawberry Waffle in replay: not decided
    const weak = await sibling(["item:b1", 0.45], ["item:b2", 0.1]);
    expect(weak).toMatchObject({ match: "none" });
    expect(weak!.candidates.map((candidate) => candidate.id)[0]).toBe("b1");
    expect(await sibling(["item:b1", 0.65], ["item:b2", 0.05])).toMatchObject({ match: "suggested", itemId: "b1" });
    // a hedge on "can't tell which" is not a rival item: the lead is measured against the next real item
    expect(await sibling(["item:b1", 0.75], ["cannot_tell", 0.3], ["item:b2", 0.05])).toMatchObject({ match: "auto", itemId: "b1" });
  });

  it("when the top level does not decide between two or three groups, describes the photo (once) and goes on with the group its words name; a pick that rests on the description is only suggested (the second opinion may confirm it)", async () => {
    described = "A chocolate muffin with a cream swirl on a white plate";
    const { calls, result } = await run((input) => ids(input)[0] === "guard" ? [...shows("item"), answer("pick", ["group:r1", 0.5], ["group:r2", 0.45])] : [answer("pick:r2", ["item:b4", 0.97])]);
    expect(describeCalls).toBe(1);
    expect(calls.map(ids).filter((list) => !list[0]!.startsWith("left:"))).toEqual([["guard", "kind", "quality", "pick"], ["pick:r2", "rival:r1"]]);
    expect(result.photos[0]).toMatchObject({ match: "suggested", itemId: "b4" });
  });

  it("when the description names none of the candidates, one text-only closed question over those labels decides; undecided there it stays a suggestion", async () => {
    described = "Something creamy and brown";
    const first = (input: DecisionInput) => ids(input)[0] === "guard" ? [...shows("item"), answer("pick", ["group:r1", 0.5], ["group:r2", 0.45])] : input.text ? [answer("described", ["group:r2", 0.93])] : [answer("pick:r2", ["item:b5", 0.97])];
    const decided = await run(first);
    expect(decided.calls.find((call) => call.text)).toMatchObject({ text: expect.stringContaining("creamy") });
    expect(decided.calls.find((call) => call.text)!.image).toBeUndefined();
    expect(decided.calls.find((call) => call.text)!.questions[0]!.options.map((option) => option.id)).toEqual(["group:r1", "group:r2", "none"]);
    expect(decided.result.photos[0]).toMatchObject({ match: "suggested", itemId: "b5" });
    const unsure = await run((input) => input.text ? [answer("described", ["group:r1", 0.5], ["group:r2", 0.45])] : ids(input)[0] === "guard" ? [...shows("item"), answer("pick", ["group:r1", 0.6], ["group:r2", 0.35])] : [answer("pick:r1", ["item:b1", 0.97])]);
    expect(unsure.result.photos[0]).toMatchObject({ match: "suggested", itemId: "b1" });
  });

  it("without the vision model (or when its description fails) there is no description fallback: the undecided level only suggests, and the grouping is the shared words of the names alone", async () => {
    const script = (input: DecisionInput) => ids(input)[0] === "guard" ? [...shows("item"), answer("pick", ["group:r1", 0.5], ["group:r2", 0.45])] : ids(input)[0]!.startsWith("left:") ? [] : [answer(ids(input)[0]!, ["item:b1", 0.97])];
    const none = await run(script, category, [photo("p")], inCategory, undefined);
    expect(none.result.photos[0]!.match).not.toBe("auto");
    expect(none.calls[0]!.questions[3]!.options.map((option) => option.id)).toContain("group:r1");
    clearGroupCache();
    described = null;
    const failing = await run(script, category, [photo("p")], inCategory, { groupMenuItems: async () => { throw new ModelUnavailableError("text"); }, describePhoto: async () => { throw new ModelUnavailableError("text"); } });
    expect(failing.result.photos[0]!.match).not.toBe("auto");
    expect(failing.result.reviewed).toBe(true);
  });

  it("a none decided at the top is none, and a photo is never forced onto an item", async () => {
    const { result } = await run(() => [...shows("item"), answer("pick", ["none", 0.96])]);
    expect(result.photos[0]).toMatchObject({ status: "ok", match: "none", candidates: [] });
  });

  it("for the whole catalog asks the section first (no file name), then the section's tree", async () => {
    const { calls, result } = await run((input) => ids(input)[0] === "guard" ? [...shows("item"), answer("section", ["section:bakery", 0.94])] : [answer("pick", ["item:b6", 0.95])], whole, [photo("p", "IMG_0001.jpg")], { kind: "catalog" });
    expect(calls.map(ids)).toEqual([["guard", "kind", "quality", "section"], ["pick"]]);
    expect(calls[1]!.questions[0]!.options.filter((option) => option.id.startsWith("item:h"))).toEqual([]);
    expect(result.photos[0]).toMatchObject({ match: "auto", itemId: "b6" });
    const unknown = await run(() => [...shows("item"), answer("section", ["none", 0.9])], whole, [photo("p")], { kind: "catalog" });
    expect(unknown.result.photos[0]).toMatchObject({ status: "ok", match: "none" });
    expect(unknown.calls).toHaveLength(1);
  });

  it("a small whole catalog (6 items or fewer) is one tree: no section question", async () => {
    const small: LoadedTarget = { kind: "catalog", menu: { items: [...hot, bakery[5]!], sections: [{ id: "hot", title: { en: "Hot" } }, { id: "bakery", title: { en: "Bakery" } }] } };
    const { calls, result } = await run(() => [...shows("drink"), answer("pick", ["item:h1", 0.95])], small, [photo("p")], { kind: "catalog" });
    expect(calls.map(ids)).toEqual([["guard", "kind", "quality", "pick"]]);
    expect(result.photos[0]).toMatchObject({ match: "auto", itemId: "h1" });
  });

  it("a section with more than 6 items at the top still asks at most 6 options plus none in every question", async () => {
    const many = Array.from({ length: 25 }, (_, index) => ({ id: `m${index}`, title: { en: `Dish${String.fromCharCode(97 + index)}` }, priceMinor: 1, sectionIds: ["x"] }));
    const { calls } = await run(() => [...shows("item"), answer("pick", ["none", 0.9])], { kind: "catalog", categoryId: "x", menu: { items: many, sections: [] } }, [photo("p")], { kind: "catalog", categoryId: "x" }, undefined);
    expect(calls[0]!.questions[3]!.options.length).toBeLessThanOrEqual(7);
  });

  it("matches nothing for a refused or unsure guard, a blurry photo, a photo too big for d1, or a model that is down", async () => {
    const script = (input: DecisionInput): ClosedAnswer[] => {
      const name = Buffer.from(input.image!.bytes).toString();
      if (name === "huge") throw new ImageTooLargeError(11_970, 10_000);
      if (name === "down") throw new ModelUnavailableError("decision");
      if (name === "bad") return [answer("guard", ["instructions", 0.95])];
      if (name === "murky") return [answer("guard", ["clean", 0.6], ["unrelated", 0.3])];
      if (name === "blur") return [answer("guard", ["clean", 0.98]), answer("kind", ["item", 0.95]), answer("quality", ["blurry", 0.9])];
      return shows("item");
    };
    const { result } = await run(script, category, ["bad", "murky", "blur", "huge", "down"].map((id) => photo(id)));
    expect(result.photos.map((entry) => [entry.imageId, entry.status, entry.match])).toEqual([["bad", "refused", "none"], ["murky", "unsure", "none"], ["blur", "not_clear", "none"], ["huge", "too_large", "none"], ["down", "unsure", "none"]]);
    expect(result.reviewed).toBe(false);
  });

  it("still matches a food photo whose guard is unsure (live d1 answers `unclear` 0.4 to 0.7 on a plain photo with no text), and refuses only a confident bad guard", async () => {
    const plain = (guard: ClosedAnswer) => [guard, answer("kind", ["drink", 0.93]), answer("quality", ["clear", 0.95]), answer("pick", ["item:b6", 0.93])];
    const photoOf = async (script: ClosedAnswer[]) => (await run(() => script, category, [photo("p")], inCategory)).result.photos[0];
    expect(await photoOf(plain(answer("guard", ["unclear", 0.57], ["clean", 0.36])))).toMatchObject({ status: "ok", match: "auto", itemId: "b6" });
    expect(await photoOf(plain(answer("guard", ["clean", 0.39], ["unclear", 0.34], ["unrelated", 0.24])))).toMatchObject({ status: "ok", match: "auto", itemId: "b6" });
    expect(await photoOf(plain(answer("guard", ["instructions", 0.95])))).toMatchObject({ status: "refused", match: "none" });
  });

  it("an unexpected failure on one photo makes only that photo unsure; the other photos of the batch are still matched", async () => {
    const script = (input: DecisionInput): ClosedAnswer[] => {
      if (Buffer.from(input.image!.bytes).toString() === "boom") throw new TypeError("unexpected");
      return [...shows("item"), answer("pick", [Buffer.from(input.image!.bytes).toString() === "c" ? "item:b7" : "item:b6", 0.95])];
    };
    const original = console.error; console.error = () => undefined;
    try {
      const { result } = await run(script, category, ["a", "boom", "c"].map((id) => photo(id)));
      expect(result.photos.map((entry) => [entry.imageId, entry.status, entry.match])).toEqual([["a", "ok", "auto"], ["boom", "unsure", "none"], ["c", "ok", "auto"]]);
    } finally { console.error = original; }
  });

  it("reads what a photo shows at the looser kind gate (live d1: 0.72 to 0.90 on real photos), while the item still needs the default gate to match automatically", async () => {
    const lowKind = (kind: string, confidence: number, ...item: Array<[string, number]>) => [answer("guard", ["clean", 0.98]), answer("kind", [kind, confidence], ["other", 0.1]), answer("quality", ["clear", 0.95]), answer("pick", ...item)];
    const photoOf = async (script: ClosedAnswer[]) => (await run(() => script, category, [photo("p")], inCategory)).result.photos[0];
    expect(await photoOf(lowKind("drink", 0.6, ["item:b6", 0.93]))).toMatchObject({ status: "ok", kind: "drink", match: "auto", itemId: "b6" });
    // a kind d1 is unsure of even at the looser gate never matches
    expect(await photoOf(lowKind("drink", 0.45, ["item:b6", 0.93]))).toMatchObject({ status: "unsure", match: "none" });
    // the item keeps the default gate: not sure of the item is a suggestion for the owner to accept, never automatic
    expect(await photoOf(lowKind("item", 0.6, ["item:b6", 0.68], ["none", 0.25]))).toMatchObject({ status: "ok", kind: "item", match: "suggested", itemId: "b6" });
    // a kind that is not a product never reaches the item step
    expect(await photoOf(lowKind("place", 0.6, ["item:b6", 0.99]))).toMatchObject({ kind: "place", match: "none" });
  });

  it("does not match a menu page, a logo or (for the catalog) a place photo to an item, and says what it shows", async () => {
    for (const kind of ["menu_page", "logo", "place"]) {
      const { calls, result } = await run(() => shows(kind), whole);
      expect(result.photos[0]).toMatchObject({ status: "ok", kind, match: "none", candidates: [] });
      expect(calls).toHaveLength(1);
    }
  });

  it("matches the services cards by title and description, and the branches by title", async () => {
    const services: LoadedTarget = { kind: "services", cards: [{ id: "svc-1", title: "Catering", description: "Trays for events" }, { id: "svc-2", title: "Kids party" }] };
    const { calls, result } = await run(() => [...shows("place"), answer("pick", ["item:svc-1", 0.95])], services, [photo("p")], { kind: "services" });
    expect(calls[0]!.questions[3]!.prompt).toContain("service");
    expect(calls[0]!.questions[3]!.options[0]!.label).toBe("Catering: Trays for events");
    expect(result.photos[0]).toMatchObject({ match: "auto", itemId: "svc-1", kind: "place" });
    const branches: LoadedTarget = { kind: "branches", cards: [{ id: "b1", title: "Maadi" }, { id: "b2", title: "Zamalek" }] };
    const branch = await run(() => [...shows("place"), answer("pick", ["item:b2", 0.6], ["item:b1", 0.3])], branches, [photo("p")], { kind: "branches" });
    expect(branch.calls[0]!.questions[3]!.prompt).toContain("branch");
    expect(branch.result.photos[0]).toMatchObject({ match: "suggested", itemId: "b2" });
  });

  it("only classifies for the gallery (food, place or other) and asks nothing to match", async () => {
    const { calls, result } = await run((input) => shows(["item", "place", "logo"][Number(Buffer.from(input.image!.bytes).toString().slice(1))]!), { kind: "gallery" }, [photo("p0"), photo("p1"), photo("p2")], { kind: "gallery" });
    expect(calls.every((call) => ids(call).join() === "guard,kind,quality")).toBe(true);
    expect(result.photos.map((entry) => [entry.gallery, entry.match])).toEqual([["food", "none"], ["place", "none"], ["other", "none"]]);
  });
});

describe("one photo per item, extra photos and the runner-up group", () => {
  it("two photos claiming one item: the stronger match is its own photo, the other stays on it as a more photo", async () => {
    const script = (input: DecisionInput): ClosedAnswer[] => {
      const who = Buffer.from(input.image!.bytes).toString();
      return [...shows("item"), answer("pick", ["item:b6", who === "weak" ? 0.9 : 0.99], ["item:b7", 0.05])];
    };
    const { result } = await run(script, category, [photo("weak"), photo("strong")]);
    expect(result.photos.map((entry) => [entry.imageId, entry.match, entry.itemId, entry.reason])).toEqual([["weak", "auto", "b6", "extra_photo"], ["strong", "auto", "b6", undefined]]);
  });

  it("a more photo is checked against the item's own photo of the batch: only a sure \"same\" keeps it; no, unsure, a weak yes or no answer make it a suggestion", async () => {
    const script = (input: DecisionInput): ClosedAnswer[] => { const who = Buffer.from(input.image!.bytes).toString(); return [...shows("item"), answer("pick", ["item:b6", who === "own" ? 0.99 : 0.95])]; };
    const kept = await run(script, category, [photo("own"), photo("more")]);
    expect(sameAsked).toEqual([["own", "more"]]);
    expect(kept.result.photos[1]).toMatchObject({ match: "auto", itemId: "b6", reason: "extra_photo" });
    for (const answerNow of [{ same: false, confidence: 0.95 }, { same: null, confidence: 0.9 }, { same: true, confidence: 0.6 }, null]) {
      sameAnswer = () => answerNow;
      const { result } = await run(script, category, [photo("own"), photo("more")]);
      expect(result.photos.map((entry) => [entry.match, entry.reason]), JSON.stringify(answerNow)).toEqual([["auto", undefined], ["suggested", "extra_photo"]]);
    }
    const withoutCheck = vision();
    delete withoutCheck.sameDish;
    const { result } = await run(script, category, [photo("own"), photo("more")], inCategory, withoutCheck);
    expect(result.photos[1]).toMatchObject({ match: "suggested", reason: "extra_photo" });
  });

  it("an item with a flavour choice (a merged family): the photo goes on it, and d1's decided flavour tags the photo to that choice; unsure leaves the item only", async () => {
    const flavour = { id: "flavour", title: { en: "Flavour" }, selection: "single", required: true, values: [{ label: { en: "Nutella", ar: "نوتيلا" } }, { label: { en: "Strawberry" }, priceMinorDelta: 500 }] };
    const waffle: LoadedTarget = { kind: "catalog", categoryId: "bakery", menu: { items: [{ id: "w", title: { en: "Waffle" }, priceMinor: 8500, sectionIds: ["bakery"], options: [flavour] }, ...bakery.slice(5, 7)], sections: [] } };
    const script = (pick: Array<[string, number]>) => (input: DecisionInput) => ids(input)[0] === "guard" ? [...shows("item"), answer("pick", ["item:w", 0.95])] : ids(input)[0] === "flavour" ? [answer("flavour", ...pick)] : [];
    const sure = await run(script([["flavour:1", 0.95], ["cannot_tell", 0.03]]), waffle);
    expect(sure.result.photos[0]).toMatchObject({ match: "auto", itemId: "w", choice: 1 });
    const question = sure.calls.find((call) => ids(call)[0] === "flavour")!.questions[0]!;
    expect(question.options.map((option) => option.id)).toEqual(["flavour:0", "flavour:1", "cannot_tell", "none"]);
    expect(question.options[0]!.label).toBe("Nutella / نوتيلا");
    // "can't tell which" leading, or a flavour under the tight gate (0.85), tags nothing
    expect((await run(script([["cannot_tell", 0.9], ["flavour:0", 0.05]]), waffle)).result.photos[0]!.choice).toBeUndefined();
    expect((await run(script([["flavour:0", 0.85], ["flavour:1", 0.05]]), waffle)).result.photos[0]!.choice).toBeUndefined();
    // a second photo of the item is asked whether it shows the waffle in any flavour
    sameAsked = [];
    let asked: string | undefined;
    const flavouredVision = { ...vision(), sameDish: async (_first: { bytes: ArrayBuffer }, _second: { bytes: ArrayBuffer }, settings: { anyFlavourOf?: string | undefined }) => { asked = settings.anyFlavourOf; return { same: true, confidence: 0.9 }; } };
    const both = await run(script([["flavour:0", 0.95]]), waffle, [photo("p1"), photo("p2")], inCategory, flavouredVision as NonNullable<PhotoModels["vision"]>);
    expect(both.result.photos.map((entry) => entry.match)).toEqual(["auto", "auto"]);
    expect(asked).toBe("Waffle");
  });

  it("a drink's more photo in the same batch needs a same-dish answer of 0.9: 0.85 leaves it a suggestion, while a dish's stays at 0.8", async () => {
    const both = (kind: string) => run(() => [...shows(kind), answer("pick", ["item:b6", 0.95])], category, [photo("p1"), photo("p2")]);
    sameAnswer = () => ({ same: true, confidence: 0.85 });
    expect((await both("drink")).result.photos.map((entry) => entry.match)).toEqual(["auto", "suggested"]);
    expect((await both("item")).result.photos.map((entry) => entry.match)).toEqual(["auto", "auto"]);
    sameAnswer = () => ({ same: true, confidence: 0.9 });
    expect((await both("drink")).result.photos.map((entry) => entry.match)).toEqual(["auto", "auto"]);
  });

  it("an item the owner app placed in an earlier batch of the same call: a decided photo for it is a suggestion to check against that photo (confirm), never a new own photo and never auto unchecked", async () => {
    const loaded = { ...category, earlier: ["b6"] } as LoadedTarget;
    const { result } = await run(() => [...shows("item"), answer("pick", ["item:b6", 0.95])], loaded, [photo("p1"), photo("p2")]);
    expect(result.photos.map((entry) => [entry.match, entry.itemId, entry.reason, entry.confirm])).toEqual([["suggested", "b6", "extra_photo", true], ["suggested", "b6", "extra_photo", true]]);
    expect(sameAsked).toEqual([]);
    // an item whose photo is in the saved draft keeps its decision, as before (the app holds no copy of that photo to compare)
    const draft = await run(() => [...shows("item"), answer("pick", ["item:b6", 0.95])], { ...category, notes: new Map([["b6", { taken: true }]]) } as LoadedTarget);
    expect(draft.result.photos[0]).toMatchObject({ match: "auto", reason: "extra_photo" });
    expect(draft.result.photos[0]!.confirm).toBeUndefined();
  });

  it("the photo pair route's check: only a sure \"same\" is true; no, unsure, a weak yes, an error or no model are false", async () => {
    const pair = (id: string) => ({ main: photo(`m-${id}`), extra: photo(id) });
    const answers: Record<string, { same: boolean | null; confidence: number } | null> = { a: { same: true, confidence: 0.85 }, b: { same: false, confidence: 0.9 }, c: { same: null, confidence: 0.5 }, d: { same: true, confidence: 0.7 }, e: null };
    const ask = async (_main: { bytes: ArrayBuffer }, extra: { bytes: ArrayBuffer }) => { const id = Buffer.from(extra.bytes).toString(); if (id === "f") throw new Error("down"); return answers[id] ?? null; };
    expect(await samePairs(["a", "b", "c", "d", "e", "f"].map(pair), ask)).toEqual([true, false, false, false, false, false]);
    expect(await samePairs([pair("a")], undefined)).toEqual([false]);
    // a drink needs 0.9: different coffees were called the same at 0.75 to 0.8 (pairs eval 2026-12-21)
    answers.g = { same: true, confidence: 0.9 };
    expect(await samePairs([{ ...pair("a"), drink: true }, { ...pair("g"), drink: true }], ask)).toEqual([false, true]);
  });

  it("an item that already holds a photo in the draft never gets a new own photo: a decided photo is added as its more photo", async () => {
    const loaded: LoadedTarget = { ...category, notes: new Map([["b6", { taken: true }]]) } as LoadedTarget;
    const { result } = await run(() => [...shows("item"), answer("pick", ["item:b6", 0.95])], loaded);
    expect(result.photos[0]).toMatchObject({ match: "auto", itemId: "b6", reason: "extra_photo" });
  });

  it("when the top level is not sure between two groups, the runner-up group's question rides in the same call and its likeliest item is offered as a candidate", async () => {
    const { calls, result } = await run((input) => ids(input)[0] === "guard" ? [...shows("item"), answer("pick", ["group:r1", 0.5], ["group:r2", 0.4])]
      : [answer("pick:r1", ["item:b1", 0.9], ["item:b2", 0.05], ["item:b3", 0.03]), answer("rival:r2", ["item:b5", 0.8], ["item:b4", 0.1])]);
    expect(calls.map(ids).filter((list) => list[0] !== "left:r1")).toEqual([["guard", "kind", "quality", "pick"], ["pick:r1", "rival:r2"]]);
    expect(result.photos[0]!.candidates.map((candidate) => candidate.id)).toEqual(["b1", "b2", "b5"]);
    // the runner-up group's two likeliest items go to the second opinion (eval59: Cappuccino was the rival group's second item and never offered)
    expect(opinions[0]!.options).toEqual(expect.arrayContaining(["b1", "b5", "b4"]));
  });
});

describe("the elimination round", () => {
  /** The first pass leaves the photo undecided inside San Sebastian (r1): the top level is not sure, the leaf level gives `leaf`. Question `left:r1` is the elimination round's. */
  const undecided = (leaf: Array<[string, number]>, left: (input: DecisionInput) => ClosedAnswer[] = () => []) => (input: DecisionInput): ClosedAnswer[] =>
    ids(input)[0] === "guard" ? [...shows("item"), answer("pick", ["group:r1", 0.65], ["none", 0.3])] : ids(input)[0] === "left:r1" ? left(input) : [answer("pick:r1", ...leaf)];
  const withTaken = (...taken: string[]): LoadedTarget => ({ ...category, notes: new Map(taken.map((id) => [id, { taken: true }])) }) as LoadedTarget;
  const leftCalls = (calls: DecisionInput[]) => calls.filter((call) => ids(call)[0] === "left:r1");

  it("one item left for one undecided photo: one closed question, that item against none of these, and a decided yes is only a suggestion", async () => {
    const { calls, result } = await run(undecided([["item:b2", 0.6], ["item:b1", 0.2]], () => [answer("left:r1", ["item:b2", 0.97], ["none", 0.02])]), withTaken("b1", "b3"));
    expect(leftCalls(calls)).toHaveLength(1);
    const question = leftCalls(calls)[0]!.questions[0]!;
    expect(question.options.map((option) => option.id)).toEqual(["item:b2", "none"]);
    expect(result.photos[0]).toMatchObject({ match: "suggested", itemId: "b2" });
  });

  it("one item left: an unsure answer, or none of these, leaves the photo as the first pass found it (a suggestion, never auto)", async () => {
    for (const reply of [[answer("left:r1", ["item:b2", 0.6], ["none", 0.3])], [answer("left:r1", ["none", 0.95])]]) {
      const { result } = await run(undecided([["item:b2", 0.6], ["item:b1", 0.2]], () => reply), withTaken("b1", "b3"));
      expect(result.photos[0]!.match).not.toBe("auto");
    }
  });

  it("one item left but two undecided photos: nothing is asked (only one of them could have it)", async () => {
    const { calls } = await run(undecided([["item:b2", 0.6], ["item:b1", 0.2]]), withTaken("b1", "b3"), [photo("p1"), photo("p2")]);
    expect(leftCalls(calls)).toHaveLength(0);
  });

  it("two to four left: the leaf question is asked again with only those items, and a decided answer is only a suggestion", async () => {
    const { calls, result } = await run(undecided([["item:b2", 0.55], ["item:b3", 0.4]], () => [answer("left:r1", ["item:b3", 0.97], ["item:b2", 0.01])]), withTaken("b1"));
    expect(leftCalls(calls)).toHaveLength(1);
    expect(leftCalls(calls)[0]!.questions[0]!.options.map((option) => option.id)).toEqual(["item:b2", "item:b3", "none"]);
    expect(result.photos[0]).toMatchObject({ match: "suggested", itemId: "b3" });
  });

  it("an item the first pass auto-placed in the same batch is removed too, and each undecided photo gets at most one extra call", async () => {
    const script = (input: DecisionInput): ClosedAnswer[] => {
      const who = Buffer.from(input.image!.bytes).toString();
      if (ids(input)[0] === "guard") return who === "sure" ? [...shows("item"), answer("pick", ["group:r1", 0.95])] : [...shows("item"), answer("pick", ["group:r1", 0.65], ["none", 0.3])];
      if (ids(input)[0] === "pick:r1") return who === "sure" ? [answer("pick:r1", ["item:b1", 0.97])] : [answer("pick:r1", ["item:b2", 0.5], ["item:b3", 0.45])];
      return [answer("left:r1", ["item:b3", 0.97])];
    };
    const { calls, result } = await run(script, category, [photo("sure"), photo("u1"), photo("u2")]);
    expect(leftCalls(calls)).toHaveLength(2);
    expect(leftCalls(calls)[0]!.questions[0]!.options.map((option) => option.id)).toEqual(["item:b2", "item:b3", "none"]);
    expect(result.photos.map((entry) => [entry.match, entry.itemId, entry.reason])).toEqual([["auto", "b1", undefined], ["suggested", "b3", undefined], ["suggested", "b3", undefined]]);
  });

  it("nothing left (every item of the group already has a photo): no call, and the photo stays a suggestion", async () => {
    const { calls, result } = await run(undecided([["item:b2", 0.6], ["item:b1", 0.2]]), withTaken("b1", "b2", "b3"));
    expect(leftCalls(calls)).toHaveLength(0);
    expect(result.photos[0]!.match).not.toBe("auto");
  });

  it("more than four left, or a photo whose likeliest item already has a photo (probably its extra photo), is not forced onto the items that are left", async () => {
    const many = Array.from({ length: 5 }, (_, index) => ({ id: `s${index}`, title: { en: `Flavour${index} Special` }, priceMinor: 1, sectionIds: ["x"] }));
    const wide = await run((input) => ids(input)[0] === "guard" ? [...shows("item"), answer("pick", ["group:r1", 0.65], ["none", 0.3])] : [answer("pick:r1", ["item:s0", 0.5], ["item:s1", 0.3])], { kind: "catalog", categoryId: "x", menu: { items: many, sections: [] } }, [photo("p")], { kind: "catalog", categoryId: "x" }, undefined);
    expect(wide.calls.filter((call) => ids(call)[0]!.startsWith("left:"))).toHaveLength(0);
    const likeliest = await run((input) => ids(input)[0] === "guard" ? [...shows("item"), answer("pick", ["group:r1", 0.92], ["none", 0.05])] : [answer("pick:r1", ["item:b1", 0.62], ["item:b2", 0.2])], withTaken("b1"));
    expect(leftCalls(likeliest.calls)).toHaveLength(0);
    expect(likeliest.result.photos[0]).toMatchObject({ match: "suggested", itemId: "b1", reason: "extra_photo" });
  });

  it("an answer for an item the first pass never considered (under 0.1) is not trusted: the photo stays a suggestion", async () => {
    const { result } = await run(undecided([["item:b2", 0.6], ["item:b1", 0.2]], () => [answer("left:r1", ["item:b3", 0.97])]), withTaken("b1"));
    expect(result.photos[0]!.match).not.toBe("auto");
  });
});

describe("the second opinion (the vision model, the same closed choice)", () => {
  const withTaken = (...taken: string[]): LoadedTarget => ({ ...category, notes: new Map(taken.map((id) => [id, { taken: true }])) }) as LoadedTarget;
  /** The first pass ends undecided inside San Sebastian: the group is decided, the leaf gives b2 0.6 against b3 0.3 (a suggestion: 0.92 x 0.6 = 0.55, not decided). */
  const undecided = (input: DecisionInput): ClosedAnswer[] => ids(input)[0] === "guard" ? [...shows("item"), answer("pick", ["group:r1", 0.92], ["none", 0.05])] : ids(input)[0] === "pick:r1" ? [answer("pick:r1", ["item:b2", 0.6], ["item:b3", 0.3])] : [answer("left:r1", ["item:b2", 0.5], ["item:b3", 0.4])];

  it("agrees: the same item with confidence makes the suggestion auto, and the question is the candidates plus none", async () => {
    opinion = () => ({ id: "b2", confidence: 0.95 });
    const { result } = await run(undecided);
    expect(opinions).toEqual([{ photo: "p", options: ["b2", "b3", "b1"] }]);
    expect(result.photos[0]).toMatchObject({ match: "auto", itemId: "b2" });
  });

  it("disagrees (another item, none, not confident enough, or no answer): the photo stays suggested", async () => {
    for (const reply of [{ id: "b3", confidence: 0.99 }, { id: null, confidence: 0.99 }, { id: "b2", confidence: 0.7 }, null]) {
      opinion = () => reply;
      const { result } = await run(undecided);
      expect(result.photos[0]).toMatchObject({ match: "suggested", itemId: "b2" });
    }
    opinion = () => { throw new ModelUnavailableError("text"); };
    expect((await run(undecided)).result.photos[0]).toMatchObject({ match: "suggested", itemId: "b2" });
    const noVision = await run(undecided, category, [photo("p")], inCategory, { groupMenuItems: async () => [], describePhoto: async () => null });
    expect(noVision.result.photos[0]).toMatchObject({ match: "suggested", itemId: "b2" });
  });

  it("a walk that ended just under a suggestion (likeliest item 0.3 to 0.5) is never asked: GLM alone never places a photo (held-out HO_0028, a croissant d1 leaned 0.45 to Croissant Roll Plain)", async () => {
    const weak = (input: DecisionInput): ClosedAnswer[] => ids(input)[0] === "guard" ? [...shows("item"), answer("pick", ["group:r1", 0.65], ["none", 0.3])] : [answer("pick:r1", ["item:b2", 0.6], ["item:b3", 0.3])];
    opinion = () => ({ id: "b2", confidence: 0.95 });
    expect((await run(weak)).result.photos[0]).toMatchObject({ match: "none" });
    expect(opinions).toEqual([]);
    const hopeless = (input: DecisionInput): ClosedAnswer[] => ids(input)[0] === "guard" ? [...shows("item"), answer("pick", ["group:r1", 0.4], ["none", 0.35])] : [answer("pick:r1", ["item:b2", 0.5], ["item:b3", 0.3])];
    opinions = [];
    await run(hopeless);
    expect(opinions).toEqual([]);
  });

  it("is skipped for a photo decided at every level, for a clear none, and for a photo whose item already has a photo (its extra)", async () => {
    opinion = () => ({ id: "b2", confidence: 0.99 });
    await run((input) => ids(input)[0] === "guard" ? [...shows("item"), answer("pick", ["group:r1", 0.94])] : [answer("pick:r1", ["item:b2", 0.97])]);
    await run(() => [...shows("item"), answer("pick", ["none", 0.96])]);
    const extra = await run((input) => ids(input)[0] === "guard" ? [...shows("item"), answer("pick", ["group:r1", 0.92], ["none", 0.05])] : [answer("pick:r1", ["item:b2", 0.62], ["item:b3", 0.2])], withTaken("b2"));
    expect(opinions).toEqual([]);
    expect(extra.result.photos[0]).toMatchObject({ match: "suggested", itemId: "b2", reason: "extra_photo" });
  });

  it("an elimination answer is confirmed by the second opinion or stays a suggestion", async () => {
    const script = (input: DecisionInput) => ids(input)[0] === "left:r1" ? [answer("left:r1", ["item:b3", 0.97], ["item:b2", 0.01])] : [...(ids(input)[0] === "guard" ? [...shows("item"), answer("pick", ["group:r1", 0.65], ["none", 0.3])] : [answer("pick:r1", ["item:b2", 0.55], ["item:b3", 0.4])])];
    opinion = () => ({ id: "b3", confidence: 0.95 });
    expect((await run(script, withTaken("b1"))).result.photos[0]).toMatchObject({ match: "auto", itemId: "b3" });
    opinion = () => ({ id: "b3", confidence: 0.9 });
    expect((await run(script, withTaken("b1"))).result.photos[0]).toMatchObject({ match: "suggested", itemId: "b3" });
    opinion = () => ({ id: "b2", confidence: 0.95 });
    expect((await run(script, withTaken("b1"))).result.photos[0]).toMatchObject({ match: "suggested", itemId: "b3" });
  });

  it("two photos of the same item are asked one after the other and only the first that agrees is auto (the other is its extra photo)", async () => {
    opinion = () => ({ id: "b2", confidence: 0.95 });
    const { result } = await run(undecided, category, [photo("p1"), photo("p2")]);
    expect(opinions).toHaveLength(1);
    expect(result.photos.map((entry) => [entry.match, entry.reason])).toEqual([["auto", undefined], ["suggested", "extra_photo"]]);
  });
});
