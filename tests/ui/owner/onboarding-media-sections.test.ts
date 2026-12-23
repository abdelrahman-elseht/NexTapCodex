// Covers the media step's per-section upload: one progress row per menu section, and placing a section's photos by matching them only against that
// section (target.categoryId), in batches of 20, uploading a batch's automatic matches together and attaching them with one catalog save per call, leaving suggestions for the owner's pick.
import { beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ same: [] as Array<Array<[string, string]>>, match: [] as Array<{ count: number; target: unknown; names: string[]; earlier?: readonly string[] }>, saves: [] as Array<Array<{ id: string; imageAssetId?: string | null }>>, categorySaves: [] as Array<Array<{ id: string; imageAssetId?: string | null }>>, uploads: 0, uploadRequests: 0, badFails: true, ahead: [] as string[], aheadAtMatch: [] as number[] }));
// "auto-7.jpg" is matched to item p7 (one photo per item, as the Worker sends a batch); any other automatic match to p1
const itemOf = vi.hoisted(() => (name: string) => { const number = /^auto-(\d+)\./.exec(name)?.[1]; return number ? `p${number}` : "p1"; });
vi.mock("@/apps/owner/screens/onboarding/api", () => ({
  readingImage: async (file: File, index: number) => ({ id: `img-${index}`, name: file.name, mimeType: "image/jpeg", dataBase64: "" }),
  SAME_PAIRS: 8,
  samePhotos: async (_b: string, _p: string, pairs: Array<{ main: { name: string }; extra: { name: string } }>) => { calls.same.push(pairs.map((pair) => [pair.main.name, pair.extra.name])); return pairs.map((pair) => pair.extra.name.includes("yes")); },
  matchPhotos: async (_b: string, _p: string, images: Array<{ id: string; name: string }>, target: unknown, earlier?: readonly string[]) => {
    calls.aheadAtMatch.push(calls.ahead.length);
    calls.match.push({ count: images.length, target, names: images.map((image) => image.name), ...(earlier?.length ? { earlier } : {}) });
    if (images.some((image) => image.name.startsWith("confirm"))) return images.map((image) => image.name.startsWith("confirm") ? { imageId: image.id, status: "ok", match: "suggested", reason: "extra_photo", confirm: true, itemId: "p1", candidates: [{ id: "p1", title: "One" }] } : { imageId: image.id, status: "unsure", match: "none", candidates: [] });
    if (images.some((image) => image.name.startsWith("bad") && calls.badFails)) throw new Error("model error");
    return images.map((image) => image.name.startsWith("blurry") ? { imageId: image.id, status: "not_clear", match: "none", candidates: [] } : image.name.startsWith("auto") || image.name.startsWith("bad") ? { imageId: image.id, status: "ok", match: "auto", itemId: itemOf(image.name), candidates: [] }
      : image.name.startsWith("extra") ? { imageId: image.id, status: "ok", match: "suggested", reason: "extra_photo", group: "Latte", itemId: "p1", candidates: [{ id: "p1", title: "One" }, { id: "p2", title: "Two" }] }
      : image.name.startsWith("flavour") ? { imageId: image.id, status: "ok", match: "auto", itemId: image.name.includes("tagged") ? "p4" : "p3", candidates: [{ id: "p3", title: "كيكة / Cake" }], ...(image.name.includes("tagged") ? { choice: 1 } : {}), flavourGuess: 1 }
      : image.name.startsWith("maybe") ? { imageId: image.id, status: "ok", match: "suggested", itemId: "p2", candidates: [{ id: "p1", title: "One" }, { id: "p2", title: "Two" }] }
      : { imageId: image.id, status: "unsure", match: "none", candidates: [] });
  },
}));
vi.mock("@/apps/owner/screens/onboarding/upload-photo", () => {
  const one = async (_b: string, _p: string, file: File) => { if (file.name.startsWith("squash")) throw new Error("compression failed"); return { id: `asset-${++calls.uploads}`, contentType: "image/webp" }; };
  return {
    uploadSlotPhoto: one,
    // several photos per request: each one's asset or its own Error
    uploadSlotPhotos: async (b: string, p: string, items: Array<{ file: File }>) => { calls.uploadRequests += items.length ? 1 : 0; return Promise.all(items.map((item) => one(b, p, item.file).catch((error: Error) => error))); },
    profileImageOf: () => ({}), hasImage: () => false, prepareAhead: async (file: File, slot: string) => { calls.ahead.push(`${file.name}:${slot}`); },
  };
});
vi.mock("@/apps/owner/screens/live-editor/editors/catalog-api", () => ({
  loadCatalog: async () => ({ categories: [{ id: "c1", title: { en: "Coffee" }, imageAssetId: null }, { id: "c2", title: { en: "Cakes" }, imageAssetId: "own-cover" }], products: Array.from({ length: 30 }, (_, index) => ({ id: `p${index}`, imageAssetId: null })) }),
  saveCatalog: async (_ctx: unknown, _catalog: unknown, next: { categories: Array<{ id: string; imageAssetId?: string | null }>; products: Array<{ id: string; imageAssetId?: string | null }> }) => { calls.saves.push(next.products); calls.categorySaves.push(next.categories); },
}));

const { dropPlaced, groupByDish, movePlaced, placeMatched, saveSectionPhoto, threeOf } = await import("@/apps/owner/screens/onboarding/media-placement");
const { MediaStep, mediaProgress } = await import("@/apps/owner/screens/onboarding/steps/media");
const { copyFor } = await import("@/apps/owner/screens/onboarding/copy");
const { renderToStaticMarkup } = await import("react-dom/server");
const { MemoryRouter } = await import("react-router-dom");
const { createElement } = await import("react");
const { normalizeProfileModel } = await import("@/apps/owner/screens/live-editor/profile-normalize");

const ctx = { businessId: "b", pageId: "p", locale: "ar" as const };
const file = (name: string) => new File(["x"], name, { type: "image/jpeg" });
const model = normalizeProfileModel({ businessName: "Cafe", language: "ar" }, "rtl");

describe("media step per section", () => {
  beforeEach(() => { calls.same.length = 0; calls.match.length = 0; calls.saves.length = 0; calls.categorySaves.length = 0; calls.uploads = 0; calls.uploadRequests = 0; calls.badFails = true; calls.ahead.length = 0; calls.aheadAtMatch.length = 0; });

  it("shows one row per menu section with its own count, then the items with no section, services and the gallery", () => {
    const rows = mediaProgress(model, {
      categories: [{ id: "c1", title: { ar: "قهوة", en: "Coffee" } }, { id: "c2", title: { en: "Cakes" } }, { id: "empty", title: { en: "Empty" } }],
      products: [{ id: "a", categoryIds: ["c1"], imageAssetId: "x" }, { id: "b", categoryIds: ["c1"] }, { id: "c", categoryIds: ["c2"], imageAssetId: "y" }, { id: "d" }],
    }, "ar");
    expect(rows.map(({ key, title, done, total }) => [key, title, done, total])).toEqual([["items:c1", "قهوة", 1, 2], ["items:c2", "Cakes", 1, 1], ["items", undefined, 0, 1], ["gallery", undefined, 0, null]]);
  });

  it("matches a section's photos only against that section, in batches of 20, and reports progress", async () => {
    const progress: Array<[number, number]> = [];
    const files = Array.from({ length: 25 }, (_, index) => file(index === 0 ? "auto.jpg" : "other.jpg"));
    const result = await placeMatched(ctx, "catalog", files, model, { categoryId: "c1", onProgress: (done, total) => progress.push([done, total]) });
    expect(calls.match.map(({ count, target }) => ({ count, target }))).toEqual([{ count: 20, target: { kind: "catalog", categoryId: "c1" } }, { count: 5, target: { kind: "catalog", categoryId: "c1" } }]);
    expect(progress).toEqual([[20, 25], [25, 25]]);
    expect(result).toMatchObject({ placed: 1, failed: 24, pending: [] });
    expect(calls.saves).toHaveLength(1);
    expect(calls.saves[0]!.find((product) => product.id === "p1")?.imageAssetId).toBe("asset-1");
  });

  it("starts preparing every readable photo before the AI's answer comes back, so the first card's Confirm does not wait for its encoding (browser check 2026-12-22: 54 s)", async () => {
    await placeMatched(ctx, "catalog", [file("maybe.jpg"), file("auto-2.jpg")], model, { categoryId: "c1" });
    expect(calls.ahead).toEqual(["maybe.jpg:catalog", "auto-2.jpg:catalog"]);
    expect(calls.aheadAtMatch).toEqual([2]);
    calls.ahead.length = 0;
    await placeMatched(ctx, "services", [file("maybe.jpg")], model);
    expect(calls.ahead).toEqual(["maybe.jpg:service"]);
  });

  it("uploads a call's matched photos together and attaches them all with one catalog save, across batches of 20", async () => {
    const files = Array.from({ length: 25 }, (_, index) => file(`auto-${index}.jpg`));
    const result = await placeMatched(ctx, "catalog", files, model, { categoryId: "c1" });
    expect(result.placed).toBe(25);
    expect(calls.uploadRequests).toBe(2); // one upload call per batch of 20 (the transport sends up to 8 photos a request)
    expect(calls.saves).toHaveLength(1);
  });

  it("sends the items placed by earlier batches, and checks each more photo the Worker flags against that item's own photo in one call at the end", async () => {
    const files = [file("auto.jpg"), ...Array.from({ length: 19 }, () => file("other.jpg")), file("confirm-yes.jpg"), file("confirm-no.jpg")];
    const result = await placeMatched(ctx, "catalog", files, model, { categoryId: "c1" });
    expect(calls.match.map((call) => call.earlier)).toEqual([undefined, ["p1"]]);
    expect(calls.same).toEqual([[["auto.jpg", "confirm-yes.jpg"], ["auto.jpg", "confirm-no.jpg"]]]);
    expect(result.placed).toBe(2);
    expect(result.pending).toEqual([expect.objectContaining({ extraFor: "p1" })]);
    expect(result.pending[0]!.file.name).toBe("confirm-no.jpg");
    expect(calls.saves).toHaveLength(1);
  });

  it("places only automatic matches; a suggestion waits for the owner's pick with the suggested item first", async () => {
    const result = await placeMatched(ctx, "catalog", [file("auto.jpg"), file("maybe.jpg")], model, { categoryId: "c1" });
    expect(result.placed).toBe(1);
    expect(result.pending).toHaveLength(1);
    expect(result.pending[0]!.candidates.map((candidate) => candidate.id)).toEqual(["p2", "p1"]);
  });

  it("a placed photo keeps its likeliest flavour only when the Worker was not sure of it, and the owner's picks read in the owner's language (owner decision 2026-12-22)", async () => {
    const result = await placeMatched(ctx, "catalog", [file("flavour-a.jpg"), file("flavour-tagged.jpg"), file("maybe.jpg")], model, { categoryId: "c1", titles: new Map([["p1", "واحد"], ["p2", "اتنين"]]) });
    const placed = result.outcomes.filter((outcome) => outcome.state === "placed");
    expect(placed.map((outcome) => outcome.state === "placed" ? outcome.flavourGuess : null)).toEqual([1, undefined]);
    expect(result.pending[0]!.candidates).toEqual([{ id: "p2", title: "اتنين" }, { id: "p1", title: "واحد" }]);
  });

  it("a photo for an item that already has one waits as an extra-photo pick (that item first, its group named); the suggested one keeps its group too", async () => {
    const result = await placeMatched(ctx, "catalog", [file("extra.jpg")], model, { categoryId: "c1" });
    expect(result.placed).toBe(0);
    expect(result.pending).toMatchObject([{ extraFor: "p1", group: "Latte" }]);
    expect(result.pending[0]!.candidates.map((candidate) => candidate.id)).toEqual(["p1", "p2"]);
    expect(calls.saves).toHaveLength(0);
  });

  it("lists suggestions under their dish group in the order the groups first appear, one entry each", () => {
    const list = [{ id: 1, group: "Latte" }, { id: 2, group: "Muffin" }, { id: 3, group: "Latte" }, { id: 4 }];
    expect(groupByDish(list).map(([group, entries]) => [group, entries.map((entry) => entry.id)])).toEqual([["Latte", [1, 3]], ["Muffin", [2]], ["", [4]]]);
  });

  it("one bad photo in a batch of 5 fails alone: the other 4 stay placed, and sending it again sends only that one", async () => {
    const files = [file("auto-1.jpg"), file("auto-2.jpg"), file("bad.jpg"), file("auto-3.jpg"), file("auto-4.jpg")];
    const first = await placeMatched(ctx, "catalog", files, model, { categoryId: "c1" });
    expect(first.outcomes.map((outcome) => [outcome.file.name, outcome.state]).sort()).toEqual([["auto-1.jpg", "placed"], ["auto-2.jpg", "placed"], ["auto-3.jpg", "placed"], ["auto-4.jpg", "placed"], ["bad.jpg", "failed"]]);
    expect(first).toMatchObject({ placed: 4, failed: 1 });
    // the whole call failed, so the photos were asked again one by one: no good photo is lost to the bad one
    expect(calls.match.map((entry) => entry.count)).toEqual([5, 1, 1, 1, 1, 1]);
    const savesBefore = calls.saves.length;
    calls.match.length = 0; calls.badFails = false;
    const retry = await placeMatched(ctx, "catalog", [files[2]!], model, { categoryId: "c1" });
    expect(calls.match.map((entry) => entry.names)).toEqual([["bad.jpg"]]);
    expect(retry.outcomes.map((outcome) => outcome.state)).toEqual(["placed"]);
    expect(calls.saves.length).toBe(savesBefore + 1);
  });

  it("a photo whose compression or upload fails is failed alone; the rest of its batch is placed", async () => {
    const result = await placeMatched(ctx, "catalog", [file("auto-a.jpg"), file("squash-auto.jpg"), file("auto-b.jpg")], model, { categoryId: "c1" });
    expect(result.outcomes.map((outcome) => [outcome.file.name, outcome.state]).sort()).toEqual([["auto-a.jpg", "placed"], ["auto-b.jpg", "placed"], ["squash-auto.jpg", "failed"]]);
    expect(calls.saves[0]!.find((product) => product.id === "p1")?.imageAssetId).toMatch(/^asset-/);
  });

  it("a photo the AI cannot use is unusable and does not touch the others", async () => {
    const result = await placeMatched(ctx, "catalog", [file("auto.jpg"), file("blurry.jpg")], model, { categoryId: "c1" });
    expect(result.outcomes.map((outcome) => [outcome.file.name, outcome.state]).sort()).toEqual([["auto.jpg", "placed"], ["blurry.jpg", "unusable"]]);
  });

  it("a section with no photo of its own takes its first placed item photo in the same save; one with its own photo keeps it (owner request 2026-12-21)", async () => {
    await placeMatched(ctx, "catalog", [file("auto-3.jpg"), file("auto-4.jpg")], model, { categoryId: "c1" });
    expect(calls.saves).toHaveLength(1);
    expect(calls.categorySaves[0]!.map((category) => [category.id, category.imageAssetId])).toEqual([["c1", "asset-1"], ["c2", "own-cover"]]);
    calls.categorySaves.length = 0;
    await placeMatched(ctx, "catalog", [file("auto-5.jpg")], model, { categoryId: "c2" });
    expect(calls.categorySaves[0]!.find((category) => category.id === "c2")?.imageAssetId).toBe("own-cover");
  });

  it("each menu section's row offers its own photo, says what happens without one, and mounts the photo field only when opened", () => {
    const t = copyFor("en");
    const catalog = { categories: [{ id: "c1", title: { en: "Coffee" }, imageAssetId: null }, { id: "c2", title: { en: "Cakes" }, imageAssetId: "cover" }], products: [{ id: "a", categoryIds: ["c1"] }, { id: "b", categoryIds: ["c2"] }] };
    const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(MediaStep, { t, ctx, aiAvailable: true, model, catalog, onModel: () => {}, onProductsChanged: () => {} })));
    expect(html).toContain(t.media.sectionCoverAdd);
    expect(html).toContain(t.media.sectionCoverSet);
    expect(html).toContain("we use one of its item photos");
    expect(html).not.toContain("Choose from your photos");
  });

  it("the owner sets or clears a section's own photo on its row", async () => {
    await saveSectionPhoto(ctx, "c2", null);
    expect(calls.categorySaves[0]!.map((category) => [category.id, category.imageAssetId])).toEqual([["c1", null], ["c2", null]]);
    await saveSectionPhoto(ctx, "c1", "chosen");
    expect(calls.categorySaves[1]!.find((category) => category.id === "c1")?.imageAssetId).toBe("chosen");
  });

  it("a placed photo records where it went (item, stored asset) so the owner can change it, and 'change' moves the photo and empties the old item", async () => {
    const result = await placeMatched(ctx, "catalog", [file("auto.jpg")], model, { categoryId: "c1" });
    const placed = result.outcomes[0]!;
    expect(placed).toMatchObject({ state: "placed", itemId: "p1", assetId: "asset-1" });
    calls.saves.length = 0;
    if (placed.state !== "placed") throw new Error("not placed");
    await movePlaced(ctx, "catalog", placed, "p2", model);
    expect(calls.saves[0]!.filter((product) => product.id === "p1" || product.id === "p2").map((product) => [product.id, product.imageAssetId])).toEqual([["p1", null], ["p2", "asset-1"]]);
  });
});

describe("the one-tap check's items", () => {
  it("always offers 3: the photo's own first, then the row's other items (browser check 2026-12-22: a photo not on the menu showed 0 or 1)", () => {
    const row = [{ id: "a", title: "A" }, { id: "b", title: "B" }, { id: "c", title: "C" }, { id: "d", title: "D" }];
    expect(threeOf([], row).map((entry) => entry.id)).toEqual(["a", "b", "c"]);
    expect(threeOf([{ id: "c", title: "C" }], row).map((entry) => entry.id)).toEqual(["c", "a", "b"]);
    expect(threeOf([{ id: "d", title: "D" }, { id: "c", title: "C" }, { id: "b", title: "B" }], row).map((entry) => entry.id)).toEqual(["d", "c", "b"]);
    expect(threeOf([], [{ id: "a", title: "A" }])).toHaveLength(1);
  });
});

describe("keeping a flavour's own photo", () => {
  it("takes the placed photo off its item and off a section it became the photo of, in one save (owner decision 2026-12-22: no extra slide)", async () => {
    calls.saves.length = 0; calls.categorySaves.length = 0;
    await dropPlaced(ctx, "p1", "own-cover");
    expect(calls.saves).toHaveLength(1);
    expect(calls.categorySaves[0]!.find((category) => category.id === "c2")?.imageAssetId).toBeNull();
  });
});
