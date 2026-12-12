// The blurred-preview string check (domain/media-preview.ts): what the server accepts before it stores a photo's preview.
import { describe, expect, it } from "vitest";
import { MEDIA_PREVIEW_MAX_CHARS, validMediaPreview } from "../../workers/phase1-foundation/src/domain/media-preview";
import { demoPhotoPreviews } from "../../workers/phase1-foundation/src/profile-ui/site/demo-photo-previews";

const b64 = (bytes: number[]) => btoa(String.fromCharCode(...bytes));
const ascii = (text: string) => [...text].map((character) => character.charCodeAt(0));
const webpBytes = [...ascii("RIFF"), 20, 0, 0, 0, ...ascii("WEBP"), ...ascii("VP8 "), 4, 0, 0, 0, 1, 2, 3, 4];
const avifBytes = [0, 0, 0, 24, ...ascii("ftypavif"), 0, 0, 0, 0, ...ascii("avifmif1")];

describe("validMediaPreview", () => {
  it("accepts a WebP data URI, a made preview, and an AVIF data URI", () => {
    const webp = `data:image/webp;base64,${b64(webpBytes)}`;
    expect(validMediaPreview(webp)).toBe(webp);
    const made = demoPhotoPreviews["the-bar-gallery"]!;
    expect(validMediaPreview(made)).toBe(made);
    const avif = `data:image/avif;base64,${b64(avifBytes)}`;
    expect(validMediaPreview(avif)).toBe(avif);
  });

  it("rejects a string longer than the limit", () => {
    const payload = b64([...webpBytes, ...new Array(MEDIA_PREVIEW_MAX_CHARS).fill(0)]);
    expect(`data:image/webp;base64,${payload}`.length).toBeGreaterThan(MEDIA_PREVIEW_MAX_CHARS);
    expect(validMediaPreview(`data:image/webp;base64,${payload}`)).toBeNull();
  });

  it("rejects a wrong prefix or a value that is not a string", () => {
    expect(validMediaPreview(`data:image/png;base64,${b64(webpBytes)}`)).toBeNull();
    expect(validMediaPreview(`data:image/webp,${b64(webpBytes)}`)).toBeNull();
    expect(validMediaPreview(`https://example.test/${b64(webpBytes)}`)).toBeNull();
    expect(validMediaPreview(`data:image/webp;base64,${b64(webpBytes)}")} body{`)).toBeNull();
    for (const value of [null, undefined, 5, {}, new File([], "p")]) expect(validMediaPreview(value)).toBeNull();
  });

  it("rejects bad base64", () => {
    expect(validMediaPreview("data:image/webp;base64,")).toBeNull();
    expect(validMediaPreview("data:image/webp;base64,UklGR$$$")).toBeNull();
    expect(validMediaPreview(`data:image/webp;base64,${b64(webpBytes).slice(0, -1)}`)).toBeNull();
  });

  it("rejects bytes that do not start with the file signature of the declared type", () => {
    expect(validMediaPreview(`data:image/webp;base64,${b64(avifBytes)}`)).toBeNull();
    expect(validMediaPreview(`data:image/avif;base64,${b64(webpBytes)}`)).toBeNull();
    expect(validMediaPreview(`data:image/webp;base64,${b64([...ascii("RIFF"), 20, 0, 0, 0, ...ascii("WAVE"), 0, 0, 0, 0])}`)).toBeNull();
  });
});
