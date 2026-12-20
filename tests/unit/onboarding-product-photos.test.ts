// Covers the photo step (onboarding/product-photos.ts) with stand-in models and already-loaded targets: with no category the menu section is asked first and
// then the item inside it; with a category only its items are asked (no section question, one call); decided is auto, a 0.5 likeliest item is suggested, less is
// none with candidates; a refused or unsure guard matches nothing; a menu page or place photo is not an item's; services, branches and the gallery; nothing is saved.
import { describe, expect, it } from "vitest";
import { matchProductPhotos } from "../../workers/phase1-foundation/src/onboarding/product-photos";
import type { LoadedTarget } from "../../workers/phase1-foundation/src/onboarding/photo-targets";
import { ImageTooLargeError, ModelUnavailableError, type ClosedAnswer, type DecisionInput, type DecisionModel } from "../../workers/phase1-foundation/src/bot/models";

const answer = (questionId: string, ...ranked: Array<[string, number]>): ClosedAnswer => ({ questionId, ranked: ranked.map(([optionId, confidence]) => ({ optionId, confidence })) });
const photo = (id: string, name = `${id}.jpg`) => ({ id, name, mimeType: "image/jpeg", bytes: new TextEncoder().encode(id).buffer as ArrayBuffer });
const shows = (kind: string) => [answer("guard", ["clean", 0.98]), answer("kind", [kind, 0.95]), answer("quality", ["clear", 0.95])];
const word = (index: number) => String.fromCharCode(97 + index).repeat(3);
const items = Array.from({ length: 40 }, (_, index) => ({ id: `${index < 20 ? "h" : "b"}${index}`, title: { en: `${index < 20 ? "hot" : "bak"}${word(index)}` }, priceMinor: 1000, sectionIds: [index < 20 ? "hot" : "bakery"] }));
const whole: LoadedTarget = { kind: "catalog", menu: { items, sections: [{ id: "hot", title: { en: "Hot" } }, { id: "bakery", title: { en: "Bakery" } }] } };
const ids = (call: DecisionInput) => call.questions.map((question) => question.id);
function run(script: (input: DecisionInput) => ClosedAnswer[], loaded: LoadedTarget, images = [photo("p")], target: { kind: "catalog"; categoryId?: string } | { kind: "services" | "branches" | "gallery" } = { kind: "catalog" }) {
  const calls: DecisionInput[] = [];
  const decision: DecisionModel = { classify: async (input) => { calls.push(input); return script(input); } };
  return matchProductPhotos({ decision }, { images, target, loaded }).then((result) => ({ calls, result }));
}

describe("product photos against the saved catalog", () => {
  it("without a category asks the section, then the item inside it with the photo again, and matches it auto", async () => {
    const { calls, result } = await run((input) => ids(input)[0] === "guard" ? [...shows("item"), answer("section", ["section:bakery", 0.94]), answer("item", ["none", 0.4])] : [answer("item", ["item:b25", 0.95])], whole);
    expect(calls.map(ids)).toEqual([["guard", "kind", "quality", "section", "item"], ["item"]]);
    expect(calls.every((call) => call.image !== undefined)).toBe(true);
    expect(calls[1]!.questions[0]!.options.filter((option) => option.id.startsWith("item:h"))).toEqual([]);
    expect(result).toMatchObject({ reviewed: true, photos: [{ imageId: "p", status: "ok", kind: "item", match: "auto", itemId: "b25", candidates: [] }] });
  });

  it("suggests the likeliest item at 0.5 when the section does not decide, with up to three candidates to tap, and says none below that", async () => {
    const suggested = await run(() => [...shows("item"), answer("section", ["section:hot", 0.5], ["section:bakery", 0.45]), answer("item", ["item:h3", 0.6], ["item:h4", 0.3])], whole);
    expect(suggested.calls).toHaveLength(1);
    expect(suggested.result.photos[0]).toMatchObject({ match: "suggested", itemId: "h3" });
    expect(suggested.result.photos[0]!.candidates.map((candidate) => candidate.id)).toContain("h4");
    const none = await run(() => [...shows("item"), answer("section", ["section:hot", 0.5], ["section:bakery", 0.45]), answer("item", ["item:h3", 0.3], ["item:h4", 0.28], ["none", 0.3])], whole);
    expect(none.result.photos[0]).toMatchObject({ match: "none" });
    expect(none.result.photos[0]!.itemId).toBeUndefined();
  });

  it("inside one category asks no section question: one call over that category's items, up to 30", async () => {
    const category: LoadedTarget = { kind: "catalog", categoryId: "bakery", menu: { items: items.filter((item) => item.sectionIds[0] === "bakery"), sections: [] } };
    const { calls, result } = await run(() => [...shows("drink"), answer("item", ["item:b25", 0.93])], category, [photo("p", "bak.jpg")], { kind: "catalog", categoryId: "bakery" });
    expect(calls.map(ids)).toEqual([["guard", "kind", "quality", "item"]]);
    expect(calls[0]!.questions[3]!.options.filter((option) => option.id.startsWith("item:h"))).toEqual([]);
    expect(calls[0]!.questions[3]!.options.length).toBe(21); // 20 bakery items and "none"
    expect(result.photos[0]).toMatchObject({ match: "auto", itemId: "b25", kind: "drink" });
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
    const { result } = await run(script, whole, ["bad", "murky", "blur", "huge", "down"].map((id) => photo(id)));
    expect(result.photos.map((entry) => [entry.imageId, entry.status, entry.match])).toEqual([["bad", "refused", "none"], ["murky", "unsure", "none"], ["blur", "not_clear", "none"], ["huge", "too_large", "none"], ["down", "unsure", "none"]]);
    expect(result.reviewed).toBe(false);
  });

  it("still matches a food photo whose guard is unsure (live d1 answers `unclear` 0.4 to 0.7 on a plain photo with no text), and refuses only a confident bad guard", async () => {
    const category: LoadedTarget = { kind: "catalog", categoryId: "bakery", menu: { items: items.filter((item) => item.sectionIds[0] === "bakery"), sections: [] } };
    const target = { kind: "catalog" as const, categoryId: "bakery" };
    const plain = (guard: ClosedAnswer) => [guard, answer("kind", ["drink", 0.93]), answer("quality", ["clear", 0.95]), answer("item", ["item:b25", 0.93])];
    const photoOf = async (script: ClosedAnswer[]) => (await run(() => script, category, [photo("p")], target)).result.photos[0];
    expect(await photoOf(plain(answer("guard", ["unclear", 0.57], ["clean", 0.36])))).toMatchObject({ status: "ok", match: "auto", itemId: "b25" });
    expect(await photoOf(plain(answer("guard", ["clean", 0.39], ["unclear", 0.34], ["unrelated", 0.24])))).toMatchObject({ status: "ok", match: "auto", itemId: "b25" });
    expect(await photoOf(plain(answer("guard", ["instructions", 0.95])))).toMatchObject({ status: "refused", match: "none" });
  });

  it("an unexpected failure on one photo makes only that photo unsure; the other photos of the batch are still matched", async () => {
    const script = (input: DecisionInput): ClosedAnswer[] => {
      if (Buffer.from(input.image!.bytes).toString() === "boom") throw new TypeError("unexpected");
      return [...shows("item"), answer("section", ["section:bakery", 0.94]), answer("item", ["item:b25", 0.95])];
    };
    const original = console.error; console.error = () => undefined;
    try {
      const { result } = await run(script, whole, ["a", "boom", "c"].map((id) => photo(id)));
      expect(result.photos.map((entry) => [entry.imageId, entry.status, entry.match])).toEqual([["a", "ok", "auto"], ["boom", "unsure", "none"], ["c", "ok", "auto"]]);
    } finally { console.error = original; }
  });

  it("reads what a photo shows at the looser kind gate (live d1: 0.72 to 0.90 on real photos), while the item still needs the default gate to match automatically", async () => {
    const category: LoadedTarget = { kind: "catalog", categoryId: "bakery", menu: { items: items.filter((item) => item.sectionIds[0] === "bakery"), sections: [] } };
    const target = { kind: "catalog" as const, categoryId: "bakery" };
    const lowKind = (kind: string, confidence: number, ...item: Array<[string, number]>) => [answer("guard", ["clean", 0.98]), answer("kind", [kind, confidence], ["other", 0.1]), answer("quality", ["clear", 0.95]), answer("item", ...item)];
    const photoOf = async (script: ClosedAnswer[]) => (await run(() => script, category, [photo("p")], target)).result.photos[0];
    expect(await photoOf(lowKind("drink", 0.6, ["item:b25", 0.93]))).toMatchObject({ status: "ok", kind: "drink", match: "auto", itemId: "b25" });
    // a kind d1 is unsure of even at the looser gate never matches
    expect(await photoOf(lowKind("drink", 0.45, ["item:b25", 0.93]))).toMatchObject({ status: "unsure", match: "none" });
    // the item keeps the default gate: not sure of the item is a suggestion for the owner to accept, never automatic
    expect(await photoOf(lowKind("item", 0.6, ["item:b25", 0.7], ["none", 0.2]))).toMatchObject({ status: "ok", kind: "item", match: "suggested", itemId: "b25" });
    // a kind that is not a product never reaches the item step
    expect(await photoOf(lowKind("place", 0.6, ["item:b25", 0.99]))).toMatchObject({ kind: "place", match: "none" });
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
    const { calls, result } = await run(() => [...shows("place"), answer("item", ["item:svc-1", 0.95])], services, [photo("p")], { kind: "services" });
    expect(calls[0]!.questions[3]!.prompt).toContain("service");
    expect(calls[0]!.questions[3]!.options[0]!.label).toBe("Catering: Trays for events");
    expect(result.photos[0]).toMatchObject({ match: "auto", itemId: "svc-1", kind: "place" });
    const branches: LoadedTarget = { kind: "branches", cards: [{ id: "b1", title: "Maadi" }, { id: "b2", title: "Zamalek" }] };
    const branch = await run(() => [...shows("place"), answer("item", ["item:b2", 0.6], ["item:b1", 0.3])], branches, [photo("p")], { kind: "branches" });
    expect(branch.calls[0]!.questions[3]!.prompt).toContain("branch");
    expect(branch.result.photos[0]).toMatchObject({ match: "suggested", itemId: "b2" });
  });

  it("only classifies for the gallery (food, place or other) and asks nothing to match", async () => {
    const { calls, result } = await run((input) => shows(["item", "place", "logo"][Number(Buffer.from(input.image!.bytes).toString().slice(1))]!), { kind: "gallery" }, [photo("p0"), photo("p1"), photo("p2")], { kind: "gallery" });
    expect(calls.every((call) => ids(call).join() === "guard,kind,quality")).toBe(true);
    expect(result.photos.map((entry) => [entry.gallery, entry.match])).toEqual([["food", "none"], ["place", "none"], ["other", "none"]]);
  });
});
