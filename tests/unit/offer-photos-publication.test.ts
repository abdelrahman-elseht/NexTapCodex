// A live bundle offer's own photo and custom sticker reach the published page (publication-media offer helpers,
// site-data offerPhotoMedia): they live on the offer schedule, not in the page's media references.
import { describe, expect, it } from "vitest";
import type { PublishedCatalog } from "../../workers/phase1-foundation/src/domain/catalog";
import { offerMediaIds, transformOfferMedia, type PublicationMediaRow } from "../../workers/phase1-foundation/src/domain/publication-media";
import { siteCatalogData } from "../../workers/phase1-foundation/src/profile-ui/site/site-data";

const asset = (id: string, content_type = "image/avif") => ({ id, business_id: "b", page_id: "p", object_key: id, content_type, byte_length: 1,
  sha256: "s", width: 1, height: 1, publicId: `pub_${id}` }) as unknown as PublicationMediaRow;
const bundle = { productIds: ["latte"], priceMinor: 6000, badge: "sticker" as const, endsAtUtc: "2099-01-01T00:00:00.000Z" };

describe("a live offer's own photo and sticker", () => {
  it("are collected from offer effects only", () => {
    expect(offerMediaIds([
      { kind: "offer", payload: { ...bundle, imageAssetId: "photo", stickerAssetId: "sticker" } },
      { kind: "offer", payload: { ...bundle, imageAssetId: "photo" } },
      { kind: "announcement", payload: { imageAssetId: "not-an-offer" } },
      { kind: "offer", payload: { ...bundle, imageAssetId: " " } },
    ])).toEqual(["photo", "sticker"]);
  });

  it("are published under their public ids with their file types, and dropped when not published", () => {
    const catalog = { pageId: "p", revision: 1, categories: [], products: [],
      offers: [{ ...bundle, imageAssetId: "photo", stickerAssetId: "sticker" }, { ...bundle, imageAssetId: "gone" }] } as unknown as PublishedCatalog;
    const published = transformOfferMedia(catalog, new Map([["photo", asset("photo", "image/webp")], ["sticker", asset("sticker")]]));
    expect(published.offers).toEqual([
      { ...bundle, imageAssetId: "pub_photo", imageContentType: "image/webp", stickerAssetId: "pub_sticker", stickerContentType: "image/avif" },
      bundle,
    ]);
    // the page reads each file at its address with the right extension
    expect(siteCatalogData(published, { products: {}, offers: published.offers ?? [] }).media)
      .toEqual({ pub_photo: "/media/pub_photo.webp", pub_sticker: "/media/pub_sticker.avif" });
  });
});
