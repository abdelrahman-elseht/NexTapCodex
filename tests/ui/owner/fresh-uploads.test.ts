// Guards the editor's leftover-upload cleanup and the "wait for the upload" count behind Done (e2e Dec 15: a refused
// over-limit photo stayed stored, and Done during an upload dropped the photo).
import { describe, expect, it } from "vitest";
import { markFreshUpload, startUpload, unusedFreshUploads, uploadsInFlight } from "@/apps/owner/screens/live-editor/fresh-uploads";

describe("fresh uploads", () => {
  it("names only this visit's uploads that the refused content used and the saved draft doesn't", () => {
    markFreshUpload("media-new");
    markFreshUpload("media-kept");
    const rejected = JSON.stringify({ gallery: [{ mediaAssetId: "media-new" }, { mediaAssetId: "media-kept" }, { mediaAssetId: "media-library" }] });
    const saved = JSON.stringify({ gallery: [{ mediaAssetId: "media-kept" }] });
    expect(unusedFreshUploads(rejected, saved)).toEqual(["media-new"]);
  });

  it("counts running uploads, and ending one twice counts once", () => {
    const before = uploadsInFlight();
    const end = startUpload();
    expect(uploadsInFlight()).toBe(before + 1);
    end(); end();
    expect(uploadsInFlight()).toBe(before);
  });
});
