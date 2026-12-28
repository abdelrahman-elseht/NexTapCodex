// The new setup's "photos" screen (piece J): the parts of a big section and their names, making them real sections and back, one
// photo on one item, and what the job keeps of each photo's outcome.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toCatalogPayload, type CatalogDraft } from "@/apps/owner/screens/catalog/catalog-model";
import { validateCatalogInputForLanguage } from "@/workers/phase1-foundation/src/domain/catalog-validation";
import { addList, readList } from "@/apps/owner/screens/setup/screens/menu-model";
import { joinSections, makeSections, putPhoto, sectionsOf, tilesOf, uploadGroups } from "@/apps/owner/screens/setup/screens/photos-model";

const placeMatched = vi.fn();
const uploadSlotPhoto = vi.fn();
const loadCatalog = vi.fn();
const saveCatalog = vi.fn();
vi.mock("@/apps/owner/screens/onboarding/media-placement", () => ({ placeMatched: (...args: unknown[]) => placeMatched(...args), addGallery: vi.fn(), dropPlaced: vi.fn(), movePlaced: vi.fn(), tagFlavour: vi.fn() }));
vi.mock("@/apps/owner/screens/onboarding/upload-photo", () => ({ uploadSlotPhoto: (...args: unknown[]) => uploadSlotPhoto(...args) }));
vi.mock("@/apps/owner/screens/live-editor/editors/catalog-api", () => ({ loadCatalog: (...args: unknown[]) => loadCatalog(...args), saveCatalog: (...args: unknown[]) => saveCatalog(...args) }));
vi.mock("@/apps/owner/media-upload", () => ({ warmPhotoEncoder: () => undefined }));

const { addPhotos, confirmPick, forgetJobs, jobFor, sortFiles } = await import("@/apps/owner/screens/setup/screens/photos-job");
const { removePhoto, undoPhoto } = await import("@/apps/owner/screens/setup/screens/photos-undo");

const empty = (): CatalogDraft => ({ categories: [], products: [], revision: 0 }) as unknown as CatalogDraft;
const list = (section: string, names: string[]) => `${section}:\n${names.map((name) => `${name} 50`).join("\n")}`;
const menuOf = (text: string) => addList(empty(), readList(text), "en");
const many = (n: number, name: string) => Array.from({ length: n }, (_, index) => `${name} ${index + 1}`);
/** The Worker's own check, on what a save really sends. */
const accepted = (draft: CatalogDraft) => () => validateCatalogInputForLanguage(toCatalogPayload(draft) as never, "en");

describe("new setup, item photos: upload groups", () => {
  it("keeps a section of 25 or fewer whole", () => {
    const [section] = sectionsOf(menuOf(list("Coffee", many(25, "Latte"))));
    expect(uploadGroups(section!)).toHaveLength(1);
  });

  const breakfast = [...many(12, "Omelette"), ...many(6, "Cheese plate"), ...many(16, "Halloumi sandwich")];
  const names = (text: string) => uploadGroups(sectionsOf(menuOf(text))[0]!).map((group) => [group.title!.en, group.items.length]);

  it("names both parts from their items, never after the section", () => {
    expect(names(list("Breakfast", breakfast))).toEqual([["Eggs and plates", 18], ["Sandwiches", 16]]);
    expect(names(list("Breakfast", [...many(18, "Omelette"), ...many(16, "Halloumi sandwich")]))).toEqual([["Eggs", 18], ["Sandwiches", 16]]);
  });

  const named = (title: string, items: string[]) => names(list(title, items));

  it("names a part after its first item when nothing else says what it holds", () => {
    expect(named("Food", [...many(18, "Koshary"), ...many(16, "Halloumi sandwich")])).toEqual([["Koshary 1 and more", 18], ["Sandwiches", 16]]);
    const [section] = sectionsOf(menuOf(list("Breakfast", many(34, "Koshary"))));
    const groups = uploadGroups(section!);
    expect(groups.map((group) => [group.title!.en, group.items.length])).toEqual([["Koshary 1 and more", 17], ["Koshary 18 and more", 17]]);
    expect(groups.flatMap((group) => group.items)).toEqual(section!.items);
  });

  it("cuts a section of one dish by what is in it, never under the section's own name", () => {
    expect(named("Sandwiches", [...many(8, "Chicken sandwich"), ...many(7, "Beef sandwich"), ...many(9, "Halloumi sandwich"), ...many(6, "Veggie sandwich")]))
      .toEqual([["Cheese and veg", 15], ["Chicken and meat", 15]]);
    expect(named("Coffee", [...many(16, "Latte"), ...many(12, "Iced latte")])).toEqual([["Hot drinks", 16], ["Iced drinks", 12]]);
    expect(named("Coffee", [...many(20, "Latte"), ...many(10, "Cortado")])).toEqual([["Latte 1 and more", 15], ["Latte 16 and more", 15]]);
    expect(named("Breakfast", many(34, "Omelette"))).toEqual([["Omelette 1 and more", 17], ["Omelette 18 and more", 17]]);
  });

  it("makes the parts real sections under their names, and puts the old section back", () => {
    const menu = menuOf(`${list("Breakfast", breakfast)}\n${list("Coffee", ["Latte"])}`);
    const [section] = sectionsOf(menu);
    const parts = uploadGroups(section!).map((group) => ({ title: group.title as { en: string; ar: string }, ids: group.items.map((item) => item.id) }));
    const { draft, made } = makeSections(menu, section!.id, parts);
    expect(draft.categories.map((category) => category.title.en)).toEqual(["Eggs and plates", "Sandwiches", "Coffee"]);
    expect(draft.categories[0]!.title.ar).toBe("بيض وأطباق");
    expect(sectionsOf(draft).map((each) => each.items.length)).toEqual([18, 16, 1]);
    expect(accepted(draft)).not.toThrow();
    const split = { made, title: section!.title };
    expect(tilesOf(sectionsOf(draft), { [section!.id]: split }).big[0]!.tiles.map((tile) => [tile.title?.en, tile.expected])).toEqual([["Eggs and plates", undefined], ["Sandwiches", undefined]]);
    expect(joinSections(draft, section!.id, split)).toEqual(menu);
  });

  it("expects each part's own items before the switch", () => {
    const [big] = tilesOf(sectionsOf(menuOf(list("Breakfast", breakfast))), {}).big;
    expect(big!.tiles.map((tile) => tile.expected!.length)).toEqual([18, 16]);
  });
});

describe("new setup, item photos: one photo on one item", () => {
  it("becomes the item's own and its section's picture, once", () => {
    const menu = menuOf(list("Coffee", ["Latte", "Mocha"]));
    const [latte, mocha] = menu.products;
    const one = putPhoto(menu, latte!.id, "asset-1");
    expect(one.products[0]!.imageAssetId).toBe("asset-1");
    expect(one.categories[0]!.imageAssetId).toBe("asset-1");
    expect(putPhoto(one, mocha!.id, "asset-2").categories[0]!.imageAssetId).toBe("asset-1");
    expect(putPhoto(menu, "gone", "asset-1")).toBe(menu);
  });
});

const photo = (name: string) => new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])], name, { type: "image/jpeg" });
const ctx = { businessId: "b", pageId: "p", locale: "en" as const };

describe("new setup, item photos: the work", () => {
  beforeEach(() => {
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), removeItem: (key: string) => void kept.delete(key) });
    forgetJobs(); vi.clearAllMocks();
  });

  it("leaves out what is not a photo or is too big", async () => {
    const big = new File([new Uint8Array(20 * 1024 * 1024 + 1)], "big.jpg");
    const sorted = await sortFiles([photo("a.jpg"), big, new File(["hello"], "b.jpg")]);
    expect([sorted.photos.length, sorted.tooBig, sorted.notPhoto]).toEqual([1, 1, 1]);
  });

  it("takes the same photo picked twice once", async () => {
    const sorted = await sortFiles([photo("a.jpg"), photo("a copy.jpg")]);
    expect([sorted.photos.length, sorted.twice]).toEqual([1, 1]);
  });

  it("says after a reload how many photos were not saved, until more are added there", async () => {
    const menu = menuOf(list("Coffee", ["Latte"]));
    const sectionId = menu.categories[0]!.id;
    const item = (id: number) => ({ id, file: photo(`${id}.jpg`), sectionId, candidates: [] });
    jobFor("b", "p").set(() => ({ picks: [item(1), item(2)], failed: [{ id: 3, file: photo("3.jpg"), key: sectionId, sectionId }] }));
    forgetJobs();
    const after = jobFor("b", "p");
    expect(after.get()).toMatchObject({ lost: { [sectionId]: 3 }, picks: [] });
    placeMatched.mockResolvedValue({ placed: 0, unusable: 0, failed: 0, pending: [], model: {}, outcomes: [] });
    await addPhotos(after, { ctx, into: { key: sectionId, sectionId }, files: [photo("4.jpg")], model: { gallery: [] } as never, menu });
    forgetJobs();
    expect(jobFor("b", "p").get().lost).toEqual({});
  });

  it("takes a removed photo back with Undo", async () => {
    const menu = putPhoto(menuOf(list("Coffee", ["Latte"])), "", "");
    const latte = menu.products[0]!;
    const had = putPhoto(menu, latte.id, "asset-1");
    loadCatalog.mockResolvedValue(had);
    const job = jobFor("b", "p");
    removePhoto(job, ctx, latte.id, "asset-1");
    await job.line;
    expect(job.get().undo).toMatchObject({ kind: "removed", itemId: latte.id });
    loadCatalog.mockResolvedValue({ ...menu, categories: menu.categories.map((category) => ({ ...category, imageAssetId: null })), revision: 2 });
    undoPhoto(job, ctx);
    await job.line;
    const saved = saveCatalog.mock.calls.at(-1)![2] as CatalogDraft;
    expect([saved.products[0]!.imageAssetId, saved.categories[0]!.imageAssetId]).toEqual(["asset-1", "asset-1"]);
    expect(job.get().undo).toBeNull();
  });

  it("asks only about the section's own items and keeps the unsure and failed ones", async () => {
    const menu = menuOf(list("Coffee", ["Latte", "Mocha"]));
    const sectionId = menu.categories[0]!.id;
    const [latte] = menu.products;
    const files = [photo("1.jpg"), photo("2.jpg"), photo("3.jpg")];
    placeMatched.mockResolvedValue({ placed: 1, unusable: 0, failed: 1, pending: [], model: {}, outcomes: [
      { file: files[0], state: "placed", itemId: latte!.id, assetId: "asset-1", alternatives: [] },
      { file: files[1], state: "pick", candidates: [{ id: latte!.id, title: "Latte" }], suggested: latte!.id },
      { file: files[2], state: "failed" },
    ] });
    const job = jobFor("b", "p");
    await addPhotos(job, { ctx, into: { key: `${sectionId}:1`, sectionId, expected: [latte!.id] }, files, model: { gallery: [] } as never, menu });
    expect(placeMatched.mock.calls[0]![1]).toBe("catalog");
    expect(placeMatched.mock.calls[0]![4]).toMatchObject({ categoryId: sectionId, itemIds: [latte!.id] });
    expect(job.get()).toMatchObject({ working: null, saving: 0, written: 1, report: { placed: 1 } });
    expect(job.get().picks.map((pick) => pick.suggested)).toEqual([latte!.id]);
    expect(job.get().failed).toHaveLength(1);
  });

  it("saves the owner's answer, and asks again when it did not save", async () => {
    const menu = menuOf(list("Coffee", ["Latte"]));
    const [latte] = menu.products;
    loadCatalog.mockResolvedValue({ ...menu, revision: 3 });
    saveCatalog.mockRejectedValueOnce(new Error("offline")).mockRejectedValueOnce(new Error("offline")).mockResolvedValue(4);
    uploadSlotPhoto.mockResolvedValue({ id: "asset-9", contentType: "image/avif" });
    const job = jobFor("b", "p");
    const item = { id: 1, file: photo("1.jpg"), sectionId: menu.categories[0]!.id, candidates: [] };
    job.set(() => ({ picks: [item] }));
    confirmPick(job, ctx, item, latte!.id, undefined, undefined);
    expect(job.get().picks).toEqual([]);
    await job.line;
    expect(job.get().picks).toMatchObject([{ id: 1, unsaved: true }]);
    expect(job.get().problem).toBe("save");
    confirmPick(job, ctx, job.get().picks[0]!, latte!.id, undefined, undefined);
    await job.line;
    expect(job.get().picks).toEqual([]);
    expect(saveCatalog.mock.calls.at(-1)![2].products[0].imageAssetId).toBe("asset-9");
  });
});
