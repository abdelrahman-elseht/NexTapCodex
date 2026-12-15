// The photo picker's words for a refused upload (job 7: every refusal said "Try a smaller photo", and over the plan's photo
// limit the gallery then showed only "Choose a photo for the gallery.").
import { describe, expect, it } from "vitest";
import { ApiRequestError } from "@/apps/shared/api-client";
import { OwnerConflictError } from "@/apps/owner/api";
import { OwnerMediaUploadError } from "@/apps/owner/media-upload";
import { uploadFailureText } from "@/apps/owner/screens/live-editor/editors/photo-picker";

describe("uploadFailureText", () => {
  it("names the photo limit, a dropped connection, a file type and a browser that can't prepare photos", () => {
    expect(uploadFailureText(new OwnerConflictError("image_count_limit_exceeded"), "en")).toMatch(/^You've reached the photo limit for your plan/);
    expect(uploadFailureText(new Error("Couldn't reach NexTap."), "en")).toBe("The photo did not upload because the connection dropped. Try again.");
    expect(uploadFailureText(new ApiRequestError({ code: "unsupported_or_mismatched_media_type", message: "x" }, 415), "en")).toMatch(/JPEG, PNG or WebP/);
    expect(uploadFailureText(new OwnerMediaUploadError("unsupported"), "en")).toMatch(/This browser cannot prepare/);
    expect(uploadFailureText(new OwnerMediaUploadError("too_large"), "ar")).toBe("هذه الصورة أكبر من أن تُجهّز. جرّب صورة أصغر.");
    expect(uploadFailureText(new ApiRequestError({ code: "internal_error", message: "x" }, 500), "en")).toBe("The photo did not upload. Try again, or try a smaller photo.");
  });
});
