// The new setup's "photos" screen (piece J): the upload groups of a big section, making them real sections and back, one
// photo on one item, and what the job keeps of each photo's outcome.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toCatalogPayload, type CatalogDraft } from "@/apps/owner/screens/catalog/catalog-model";
import { validateCatalogInputForLanguage } from "@/workers/phase1-foundation/src/domain/catalog-validation";
import { addList, readList } from "@/apps/owner/screens/setup/screens/menu-model";
import { joinSections, makeSections, putPhoto, sectionsOf, uploadGroups } from "@/apps/owner/screens/setup/screens/photos-model";

const placeMatched = vi.fn();
const uploadSlotPhoto = vi.fn();
const loadCatalog = vi.fn();
const saveCatalog = vi.fn();
vi.mock("@/apps/owner/screens/onboarding/media-placement", () => ({ placeMatched: (...args: unknown[]) => placeMatched(...args), addGallery: vi.fn(), dropPlaced: vi.fn(), movePlaced: vi.fn(), tagFlavour: vi.fn() }));
vi.mock("@/apps/owner/screens/onboarding/upload-photo", () => ({ uploadSlotPhoto: (...args: unknown[]) => uploadSlotPhoto(...args) }));
vi.mock("@/apps/owner/screens/live-editor/editors/catalog-api", () => ({ loadCatalog: (...args: unknown[]) => loadCatalog(...args), saveCatalog: (...args: unknown[]) => saveCatalog(...args) }));
vi.mock("@/apps/owner/media-upload", () => ({ warmPhotoEncoder: () => undefined }));

const { addPhotos, confirmPick, forgetJobs, jobFor, sortFiles } = await import("@/apps/owner/screens/setup/screens/photos-job");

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

  it("cuts a big section by the dish that splits it", () => {
    const [section] = sectionsOf(menuOf(list("Breakfast", [...many(18, "Omelette"), ...many(16, "Halloumi sandwich")])));
    const groups = uploadGroups(section!);
    expect(groups.map((group) => [group.title!.en, group.items.length])).toEqual([["Breakfast", 18], ["Sandwiches", 16]]);
    expect(groups.some((group) => group.numbered)).toBe(false);
  });

  it("cuts it into numbered runs in menu order when no dish splits it", () => {
    const [section] = sectionsOf(menuOf(list("Breakfast", many(34, "Plate"))));
    const groups = uploadGroups(section!);
    expect(groups.map((group) => [group.title!.en, group.items.length, group.numbered])).toEqual([["Breakfast 1", 17, true], ["Breakfast 2", 17, true]]);
    expect(groups.flatMap((group) => group.items)).toEqual(section!.items);
  });

  it("does not split a section by the dish it is named for", () => {
    const [section] = sectionsOf(menuOf(list("Coffee", [...many(20, "Latte"), ...many(10, "Cortado")])));
    expect(uploadGroups(section!).every((group) => group.numbered)).toBe(true);
  });

  it("makes the groups real sections and puts them back", () => {
    const menu = menuOf(`${list("Breakfast", [...many(18, "Omelette"), ...many(16, "Halloumi sandwich")])}\n${list("Coffee", ["Latte"])}`);
    const [section] = sectionsOf(menu);
    const [, sandwiches] = uploadGroups(section!);
    const { draft, made } = makeSections(menu, section!.id, [{ title: { en: "Sandwiches", ar: "ساندوتشات" }, ids: sandwiches!.items.map((item) => item.id) }]);
    expect(draft.categories.map((category) => category.title.en)).toEqual(["Breakfast", "Sandwiches", "Coffee"]);
    expect(sectionsOf(draft).map((each) => each.items.length)).toEqual([18, 16, 1]);
    expect(accepted(draft)).not.toThrow();
    const back = joinSections(draft, section!.id, made);
    expect(back).toEqual(menu);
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
  beforeEach(() => { forgetJobs(); vi.clearAllMocks(); });

  it("leaves out what is not a photo or is too big", async () => {
    const big = new File([new Uint8Array(20 * 1024 * 1024 + 1)], "big.jpg");
    const sorted = await sortFiles([photo("a.jpg"), big, new File(["hello"], "b.jpg")]);
    expect([sorted.photos.length, sorted.tooBig, sorted.notPhoto]).toEqual([1, 1, 1]);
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
    await addPhotos(job, { ctx, sectionId, files, model: { gallery: [] } as never, menu });
    expect(placeMatched.mock.calls[0]![1]).toBe("catalog");
    expect(placeMatched.mock.calls[0]![4]).toMatchObject({ categoryId: sectionId });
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
