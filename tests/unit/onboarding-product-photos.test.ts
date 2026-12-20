// Covers the photo step (onboarding/product-photos.ts) with stand-in models and already-loaded targets: a category's items are asked as a tree of small questions
// (never more than 6 options): call 1 holds the guard, kind, quality and the top question, later calls one level each inside the picked group; decided at every level
// is auto, an undecided level falls back to the description (GLM) and then only suggests; the file name is never used; the whole catalog asks the section first;
// a refused or unsure guard matches nothing; a menu page or place photo is not an item's; services, branches and the gallery; nothing is saved.
import { beforeEach, describe, expect, it } from "vitest";
import { matchProductPhotos, type PhotoModels } from "../../workers/phase1-foundation/src/onboarding/product-photos";
import { clearGroupCache } from "../../workers/phase1-foundation/src/onboarding/photo-groups";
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
/** The stand-in grouping: group g1 San Sebastian (b1 to b3), group g2 muffins (b4, b5), then b6, b7, b8 single. */
const grouping = [{ label: "San Sebastian cheesecake", children: ["b1", "b2", "b3"] }, { label: "muffin", children: ["b4", "b5"] }, "b6", "b7", "b8"];
let described: string | null, groupCalls: number, describeCalls: number, lookCalls: number;
/** The stand-in item looks: "<name> look" for each item of the section. */
const vision = (): NonNullable<PhotoModels["vision"]> => ({ groupMenuItems: async () => { groupCalls += 1; return grouping; }, describePhoto: async () => { describeCalls += 1; return described; },
  describeMenuItems: async (items) => { lookCalls += 1; return items.map((entry) => ({ id: entry.id, look: `${entry.en} as it looks on a plate` })); } });
/** d1's answer to the yes / no / not sure check. */
const checked = (yes: number, no = 0.02) => answer("check", ["yes", yes], ["no", no], ["not_sure", Math.max(0, 1 - yes - no)]);
function run(script: (input: DecisionInput) => ClosedAnswer[], loaded: LoadedTarget = category, images = [photo("p")], target: Parameters<typeof matchProductPhotos>[1]["target"] = inCategory, withVision: PhotoModels["vision"] = vision()) {
  const calls: DecisionInput[] = [];
  const decision: DecisionModel = { classify: async (input) => { calls.push(input); return script(input); } };
  return matchProductPhotos({ decision, vision: withVision }, { images, target, loaded }).then((result) => ({ calls, result }));
}
beforeEach(() => { clearGroupCache(); described = null; groupCalls = 0; describeCalls = 0; lookCalls = 0; });

describe("product photos against the saved catalog", () => {
  it("asks the guard, kind, quality and the top question first, then one question per level inside the picked group, then the check, each with at most 6 options plus none", async () => {
    const { calls, result } = await run((input) => ids(input)[0] === "guard" ? [...shows("item"), answer("pick", ["group:g1", 0.94], ["none", 0.03])] : ids(input)[0] === "check" ? [checked(0.95)] : [answer("pick:g1", ["item:b2", 0.97])]);
    expect(calls.map(ids)).toEqual([["guard", "kind", "quality", "pick"], ["pick:g1"], ["check"]]);
    expect(calls[2]!.questions[0]!.prompt).toContain("Kinder San Sebastian as it looks on a plate");
    expect(describeCalls).toBe(0);
    expect(calls.every((call) => call.image !== undefined)).toBe(true);
    expect(calls[0]!.questions[3]!.options.map((option) => option.id)).toEqual(["group:g1", "group:g2", "item:b6", "item:b7", "item:b8", "none"]);
    expect(calls[1]!.questions[0]!.options.map((option) => option.id)).toEqual(["item:b1", "item:b2", "item:b3", "none"]);
    expect(calls[0]!.questions[3]!.options[0]!.label).toContain("Blueberry San Sebastian");
    expect(result).toMatchObject({ reviewed: true, photos: [{ imageId: "p", status: "ok", kind: "item", match: "auto", itemId: "b2" }] });
    expect(result.photos[0]!.candidates.map((candidate) => candidate.id)).toEqual(expect.arrayContaining(["b1"]));
    expect(groupCalls).toBe(1);
    expect(lookCalls).toBe(1);
  });

  it("is one call when the top question already names a single item (no look-alike, so no check and no GLM), and groups and describes the section once for the whole batch; the second photo of the same item is a suggestion", async () => {
    const { calls, result } = await run(() => [...shows("drink"), answer("pick", ["item:b6", 0.95])], category, [photo("p1"), photo("p2")]);
    expect(calls.map(ids)).toEqual([["guard", "kind", "quality", "pick"], ["guard", "kind", "quality", "pick"]]);
    expect(result.photos.map((entry) => [entry.match, entry.itemId, entry.kind])).toEqual([["auto", "b6", "drink"], ["suggested", "b7", "drink"]]);
    expect(describeCalls).toBe(0);
    expect(groupCalls).toBe(1);
    expect(lookCalls).toBe(1);
  });

  it("never uses the file name: two photos with different names get exactly the same questions", async () => {
    const { calls } = await run(() => [...shows("item"), answer("pick", ["item:b6", 0.95])], category, [photo("p1", "IMG_1234.jpg"), photo("p2", "tiramisu.jpg")]);
    expect(JSON.stringify(calls[0]!.questions)).toBe(JSON.stringify(calls[1]!.questions));
  });

  it("an undecided level only suggests: the likeliest group, then the likeliest item below it with the confidences multiplied (0.5 or more); less is none with candidates", async () => {
    const script = (second: number) => (input: DecisionInput) => ids(input)[0] === "guard" ? [...shows("item"), answer("pick", ["group:g1", 0.7], ["none", 0.3])] : [answer("pick:g1", ["item:b1", second], ["item:b2", 0.05])];
    const suggested = await run(script(0.97));
    expect(suggested.result.photos[0]).toMatchObject({ match: "suggested", itemId: "b1" });
    expect(suggested.result.photos[0]!.candidates.map((candidate) => candidate.id)).toEqual(["b1", "b2", "b3"]);
    expect(suggested.calls).toHaveLength(2);
    const none = await run(script(0.6));
    expect(none.result.photos[0]).toMatchObject({ match: "none" });
    expect(none.result.photos[0]!.itemId).toBeUndefined();
    expect(none.result.photos[0]!.candidates.length).toBeGreaterThan(0);
  });

  it("a level gated tighter inside a group: 0.88 on a sibling is a suggestion, never auto", async () => {
    const { result } = await run((input) => ids(input)[0] === "guard" ? [...shows("item"), answer("pick", ["group:g1", 0.95])] : [answer("pick:g1", ["item:b1", 0.88], ["none", 0.05])]);
    expect(result.photos[0]).toMatchObject({ match: "suggested", itemId: "b1" });
  });

  it("when the top level does not decide between two or three groups, describes the photo (once) and goes on with the group its words name, then auto when the level below decides and the check says yes", async () => {
    described = "A chocolate muffin with a cream swirl on a white plate";
    const { calls, result } = await run((input) => ids(input)[0] === "guard" ? [...shows("item"), answer("pick", ["group:g1", 0.5], ["group:g2", 0.45])] : ids(input)[0] === "check" ? [checked(0.95)] : [answer("pick:g2", ["item:b4", 0.97])]);
    expect(describeCalls).toBe(1);
    expect(calls.map(ids)).toEqual([["guard", "kind", "quality", "pick"], ["pick:g2"], ["check"]]);
    expect(result.photos[0]).toMatchObject({ match: "auto", itemId: "b4" });
  });

  it("when the description names none of the candidates, one text-only closed question over those labels decides; undecided there it stays a suggestion", async () => {
    described = "Something creamy and brown";
    const first = (input: DecisionInput) => ids(input)[0] === "guard" ? [...shows("item"), answer("pick", ["group:g1", 0.5], ["group:g2", 0.45])] : input.text ? [answer("described", ["group:g2", 0.93])] : ids(input)[0] === "check" ? [checked(0.95)] : [answer("pick:g2", ["item:b5", 0.97])];
    const decided = await run(first);
    expect(decided.calls.find((call) => call.text)).toMatchObject({ text: expect.stringContaining("creamy") });
    expect(decided.calls.find((call) => call.text)!.image).toBeUndefined();
    expect(decided.calls.find((call) => call.text)!.questions[0]!.options.map((option) => option.id)).toEqual(["group:g1", "group:g2", "none"]);
    expect(decided.result.photos[0]).toMatchObject({ match: "auto", itemId: "b5" });
    const unsure = await run((input) => input.text ? [answer("described", ["group:g1", 0.5], ["group:g2", 0.45])] : ids(input)[0] === "guard" ? [...shows("item"), answer("pick", ["group:g1", 0.6], ["group:g2", 0.35])] : [answer("pick:g1", ["item:b1", 0.97])]);
    expect(unsure.result.photos[0]).toMatchObject({ match: "suggested", itemId: "b1" });
  });

  it("without the vision model (or when its description fails) there is no description fallback: the undecided level only suggests, and the grouping is the shared-words fallback", async () => {
    const script = (input: DecisionInput) => ids(input)[0] === "guard" ? [...shows("item"), answer("pick", ["group:g1", 0.5], ["group:g2", 0.45])] : [answer(ids(input)[0]!, ["item:b1", 0.97])];
    const none = await run(script, category, [photo("p")], inCategory, undefined);
    expect(none.result.photos[0]!.match).not.toBe("auto");
    expect(none.calls[0]!.questions[3]!.options.map((option) => option.id)).toContain("group:g1");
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
    expect(await photoOf(lowKind("item", 0.6, ["item:b6", 0.7], ["none", 0.2]))).toMatchObject({ status: "ok", kind: "item", match: "suggested", itemId: "b6" });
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

describe("the check after the walk, the GLM last resort, and one photo per item", () => {
  /** The walk decides b2 (inside the San Sebastian group); `second` is d1's answer to the check. */
  const walk = (second: ClosedAnswer, itemId = "item:b2") => (input: DecisionInput): ClosedAnswer[] =>
    ids(input)[0] === "guard" ? [...shows("item"), answer("pick", ["group:g1", 0.94], ["none", 0.03])] : ids(input)[0] === "check" ? [second] : [answer("pick:g1", [itemId, 0.97])];

  it("a decided yes is auto and never calls GLM; a decided no is a suggestion that starts with the next candidates and keeps the item last", async () => {
    const yes = await run(walk(checked(0.95)));
    expect(yes.result.photos[0]).toMatchObject({ match: "auto", itemId: "b2" });
    expect(describeCalls).toBe(0);
    const no = await run(walk(answer("check", ["no", 0.9], ["yes", 0.05], ["not_sure", 0.05])));
    expect(no.result.photos[0]).toMatchObject({ match: "suggested" });
    expect(no.result.photos[0]!.itemId).not.toBe("b2");
    expect(no.result.photos[0]!.candidates.map((candidate) => candidate.id)).toContain("b2");
    expect(describeCalls).toBe(0);
  });

  it("an item alone at the top level has no look-alike: no check, no GLM, auto directly", async () => {
    const { calls, result } = await run(() => [...shows("item"), answer("pick", ["item:b6", 0.95])]);
    expect(calls.map(ids)).toEqual([["guard", "kind", "quality", "pick"]]);
    expect(result.photos[0]).toMatchObject({ match: "auto", itemId: "b6" });
    expect(describeCalls).toBe(0);
  });

  it("'not sure' calls GLM as the last resort: a description that names the item confirms it, one that names another (or nothing) leaves it a suggestion", async () => {
    const unsure = answer("check", ["not_sure", 0.8], ["yes", 0.1], ["no", 0.1]);
    described = "A kinder chocolate cheesecake with a burnt top";
    const confirmed = await run(walk(unsure));
    expect(describeCalls).toBe(1);
    expect(confirmed.result.photos[0]).toMatchObject({ match: "auto", itemId: "b2" });
    clearGroupCache(); describeCalls = 0; described = "A blueberry cheesecake";
    const other = await run(walk(unsure));
    expect(describeCalls).toBe(1);
    expect(other.result.photos[0]).toMatchObject({ match: "suggested", itemId: "b2" });
    clearGroupCache(); describeCalls = 0; described = null;
    const nothing = await run(walk(unsure));
    expect(nothing.result.photos[0]).toMatchObject({ match: "suggested", itemId: "b2" });
  });

  it("two photos claiming one item: the stronger match wins, the other falls back to its next candidate as a suggestion", async () => {
    const script = (input: DecisionInput): ClosedAnswer[] => {
      const who = Buffer.from(input.image!.bytes).toString();
      return ids(input)[0] === "guard" ? [...shows("item"), answer("pick", [who === "weak" ? "item:b6" : "item:b6", who === "weak" ? 0.9 : 0.99], ["item:b7", 0.05])] : [];
    };
    const { result } = await run(script, category, [photo("weak"), photo("strong")]);
    expect(result.photos.map((entry) => [entry.imageId, entry.match, entry.itemId])).toEqual([["weak", "suggested", "b7"], ["strong", "auto", "b6"]]);
  });

  it("an item that already holds a photo in the draft is never filled automatically: the photo is a suggestion for the owner to confirm", async () => {
    const loaded: LoadedTarget = { ...category, notes: new Map([["b6", { taken: true }]]) } as LoadedTarget;
    const { result } = await run(() => [...shows("item"), answer("pick", ["item:b6", 0.95])], loaded);
    expect(result.photos[0]).toMatchObject({ match: "suggested", itemId: "b6" });
  });

  it("the menu description and the section's name are sent to write each item's look; a service card is never described as a dish", async () => {
    let seen: unknown[] = [];
    const logging: NonNullable<PhotoModels["vision"]> = { ...vision(), describeMenuItems: async (items, section) => { seen = [items, section]; return []; } };
    const loaded: LoadedTarget = { ...category, sectionTitle: "Bakery", notes: new Map([["b1", { about: "كريمة وبسكوت" }]]) } as LoadedTarget;
    await run(() => [...shows("item"), answer("pick", ["none", 0.9])], loaded, [photo("p")], inCategory, logging);
    expect(seen[1]).toBe("Bakery");
    expect((seen[0] as Array<{ id: string; about?: string }>).find((item) => item.id === "b1")).toMatchObject({ about: "كريمة وبسكوت" });
    clearGroupCache(); lookCalls = 0;
    const services: LoadedTarget = { kind: "services", cards: [{ id: "s1", title: "Catering" }, { id: "s2", title: "Kids party" }] };
    await run(() => [...shows("place"), answer("pick", ["none", 0.9])], services, [photo("p")], { kind: "services" });
    expect(lookCalls).toBe(0);
  });
});
