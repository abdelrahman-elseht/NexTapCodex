import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  OwnerProfileSectionEditor,
  ownerProfileSectionValidation,
  updateOwnerAbout,
  updateOwnerGalleryImage,
  updateOwnerProfileView,
} from "@/apps/owner/profile-section-editor";

describe("owner profile section editor", () => {
  it("round-trips the established about content while preserving existing fields", () => {
    const original = { heading: "About", body: "A profile", displayStyle: "compact" };
    const updated = updateOwnerAbout(updateOwnerAbout(original, "heading", "Our story"), "body", "Made in Cairo");
    expect(updated).toEqual({ heading: "Our story", body: "Made in Cairo", displayStyle: "compact" });
    expect(ownerProfileSectionValidation("about", updated, "en")).toBeNull();
    expect(renderToStaticMarkup(<OwnerProfileSectionEditor kind="about" value={updated} locale="en" onChange={vi.fn()} />))
      .toContain('value="Our story"');
  });

  it("round-trips gallery image fields and preserves the media reference", () => {
    const original = [{ src: "/media/photo.webp", alt: "Storefront", mediaAssetId: "media-1" }];
    const updated = updateOwnerGalleryImage(original, 0, { alt: "Front entrance" });
    expect(updated).toEqual([{ src: "/media/photo.webp", alt: "Front entrance", mediaAssetId: "media-1" }]);
    expect(ownerProfileSectionValidation("gallery", updated, "en")).toBeNull();
    expect(renderToStaticMarkup(<OwnerProfileSectionEditor kind="gallery" value={updated} locale="en" onChange={vi.fn()} />))
      .toContain('value="Front entrance"');
  });

  it("round-trips profile fields without discarding nested or unrelated template content", () => {
    const original = { businessName: "Shop", brandName: "Brand", contact: { phone: "123", whatsapp: "wa.me/shop" }, actions: { directions: "https://maps.test" }, about: { heading: "About", body: "Story" }, services: [{ id: "cut" }], gallery: [{ src: "/a.webp", alt: "A" }] };
    const updated = updateOwnerProfileView(updateOwnerProfileView(original, "contact.phone", "456"), "about.body", "New story");
    expect(updated).toMatchObject({ contact: { phone: "456", whatsapp: "wa.me/shop" }, about: { heading: "About", body: "New story" }, services: [{ id: "cut" }], gallery: [{ src: "/a.webp", alt: "A" }] });
    expect(ownerProfileSectionValidation("profile-view", updated, "en")).toBeNull();
    const html = renderToStaticMarkup(<OwnerProfileSectionEditor kind="profile-view" value={updated} locale="en" onChange={vi.fn()} />);
    expect(html).toContain('value="456"');
    expect(html).toContain(">New story</textarea>");
  });

  it("reports invalid content without offering a guessed schema for other sections", () => {
    expect(ownerProfileSectionValidation("about", { heading: "About", body: " " }, "en"))
      .toBe("Add both an about heading and description.");
    expect(ownerProfileSectionValidation("gallery", [{ src: "/image.webp" }], "en"))
      .toBe("Each gallery image needs a source and alternative text.");
    const invalidGallery = renderToStaticMarkup(<OwnerProfileSectionEditor kind="gallery" value={[{ src: "/image.webp" }]} locale="en" onChange={vi.fn()} />);
    expect(invalidGallery).toContain('role="alert"');
    expect(ownerProfileSectionValidation("unknown-kind", {}, "en"))
      .toContain("no structured editor yet");
  });
});
