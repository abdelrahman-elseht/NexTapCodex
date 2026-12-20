// Covers the media step's per-section upload: one progress row per menu section, and placing a section's photos by matching them only against that
// section (target.categoryId), in batches of 20, placing automatic matches with one catalog save per batch and leaving suggestions for the owner's pick.
import { beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ match: [] as Array<{ count: number; target: unknown }>, saves: [] as Array<Array<{ id: string; imageAssetId?: string | null }>>, uploads: 0 }));
vi.mock("@/apps/owner/screens/onboarding/api", () => ({
  readingImage: async (file: File, index: number) => ({ id: `img-${index}`, name: file.name, mimeType: "image/jpeg", dataBase64: "" }),
  matchPhotos: async (_b: string, _p: string, images: Array<{ id: string; name: string }>, target: unknown) => {
    calls.match.push({ count: images.length, target });
    return images.map((image) => image.name.startsWith("auto") ? { imageId: image.id, status: "ok", match: "auto", itemId: "p1", candidates: [] }
      : image.name.startsWith("maybe") ? { imageId: image.id, status: "ok", match: "suggested", itemId: "p2", candidates: [{ id: "p1", title: "One" }, { id: "p2", title: "Two" }] }
      : { imageId: image.id, status: "unsure", match: "none", candidates: [] });
  },
}));
vi.mock("@/apps/owner/screens/onboarding/upload-photo", () => ({ uploadSlotPhoto: async () => ({ id: `asset-${++calls.uploads}`, contentType: "image/webp" }), profileImageOf: () => ({}), hasImage: () => false }));
vi.mock("@/apps/owner/screens/live-editor/editors/catalog-api", () => ({
  loadCatalog: async () => ({ categories: [], products: [{ id: "p1", imageAssetId: null }, { id: "p2", imageAssetId: null }] }),
  saveCatalog: async (_ctx: unknown, _catalog: unknown, next: { products: Array<{ id: string; imageAssetId?: string | null }> }) => { calls.saves.push(next.products); },
}));

const { placeMatched } = await import("@/apps/owner/screens/onboarding/media-placement");
const { mediaProgress } = await import("@/apps/owner/screens/onboarding/steps/media");
const { normalizeProfileModel } = await import("@/apps/owner/screens/live-editor/profile-normalize");

const ctx = { businessId: "b", pageId: "p", locale: "ar" as const };
const file = (name: string) => new File(["x"], name, { type: "image/jpeg" });
const model = normalizeProfileModel({ businessName: "Cafe", language: "ar" }, "rtl");

describe("media step per section", () => {
  beforeEach(() => { calls.match.length = 0; calls.saves.length = 0; calls.uploads = 0; });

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
    expect(calls.match).toEqual([{ count: 20, target: { kind: "catalog", categoryId: "c1" } }, { count: 5, target: { kind: "catalog", categoryId: "c1" } }]);
    expect(progress).toEqual([[20, 25], [25, 25]]);
    expect(result).toMatchObject({ placed: 1, unusable: 24, pending: [] });
    expect(calls.saves).toHaveLength(1);
    expect(calls.saves[0]!.find((product) => product.id === "p1")?.imageAssetId).toBe("asset-1");
  });

  it("places only automatic matches; a suggestion waits for the owner's pick with the suggested item first", async () => {
    const result = await placeMatched(ctx, "catalog", [file("auto.jpg"), file("maybe.jpg")], model, { categoryId: "c1" });
    expect(result.placed).toBe(1);
    expect(result.pending).toHaveLength(1);
    expect(result.pending[0]!.candidates.map((candidate) => candidate.id)).toEqual(["p2", "p1"]);
  });
});
