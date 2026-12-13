// Owns the gallery's photo limits and the photo window markup; excludes the window's motion (morph-dialog.js).
import { describe, expect, it } from "vitest";
import { galleryPhotoCount, MAX_GALLERY_EXTRAS, MAX_GALLERY_PHOTOS, validateProfileGallery } from "../../workers/phase1-foundation/src/domain/profile-gallery";
import { validateProfileContentFields } from "../../workers/phase1-foundation/src/domain/profile-validation";
import { renderSiteProfileBody } from "../../workers/phase1-foundation/src/profile-ui/site/site-body-profile";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";

const photo = (n: number) => ({ src: `/p/${n}.avif`, alt: `Photo ${n}` });

describe("gallery limits", () => {
  it("counts each different photo once, extras included", () => {
    expect(galleryPhotoCount([{ ...photo(1), extras: [photo(2), photo(1)] }, { ...photo(2), extras: [photo(3)] }])).toBe(3);
    expect(galleryPhotoCount([{ src: "", alt: "", mediaAssetId: "a" }, { src: "", alt: "", mediaAssetId: "a" }])).toBe(1);
    expect(galleryPhotoCount(northsideDemoProfile.gallery)).toBe(12);
  });

  it(`takes ${MAX_GALLERY_EXTRAS} extras on a photo and ${MAX_GALLERY_PHOTOS} different photos, and no more`, () => {
    const extras = (from: number) => Array.from({ length: MAX_GALLERY_EXTRAS }, (_, i) => photo(from + i));
    expect(() => validateProfileGallery({ gallery: [{ ...photo(0), extras: extras(1) }, { ...photo(15), extras: extras(16) }] })).not.toThrow();
    expect(() => validateProfileContentFields({ gallery: [{ ...photo(0), extras: [...extras(1), photo(99)] }] })).toThrow(/invalid_profile_gallery/);
    // 30 photos spread across three cards, then one more different photo
    const thirty = [{ ...photo(0), extras: extras(1) }, { ...photo(15), extras: extras(16) }];
    expect(() => validateProfileGallery({ gallery: [...thirty, { ...photo(29) }] })).not.toThrow();
    expect(() => validateProfileGallery({ gallery: [...thirty, { ...photo(30) }] })).toThrow(/invalid_profile_gallery/);
    // a photo used again in another place does not count again
    expect(() => validateProfileGallery({ gallery: [...thirty, { ...photo(3), extras: [photo(7), photo(20)] }] })).not.toThrow();
    expect(() => validateProfileGallery({ gallery: [{ ...photo(0), extras: "x" }] })).toThrow(/invalid_profile_gallery/);
  });
});

describe("gallery photo window", () => {
  it("makes each photo open the window and keeps its extras out of the page until then", () => {
    const html = renderSiteProfileBody(northsideDemoProfile);
    expect(html.match(/<button class="gallery-card" type="button" data-md-trigger aria-controls="gallery-view"/g)).toHaveLength(3);
    expect(html).toContain('<dialog class="md-dialog sheet-dialog" id="gallery-view"');
    const templates = [...html.matchAll(/<template>(.*?)<\/template>/g)].map((m) => (m[1] ?? "").match(/class="gallery-extra[ "]/g)?.length ?? 0);
    // an extra with a blurred preview carries one more class after gallery-extra
    expect(templates).toEqual([8, 2, 4]);
    expect(html).toContain('alt="Coffee at the bar" width="460" height="264" decoding="async"');
  });
});
