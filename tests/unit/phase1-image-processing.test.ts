import { describe, expect, it } from "vitest";
import { validateCompressedImage } from "../../workers/phase1-foundation/src/domain/image-processing";

// Images encoded with the browser compressor, including browser-captured alpha output.
import { opaqueAvif } from "../fixtures/phase1-d1/avif-fixtures";
const transparentAvif = "AAAAHGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZgAAAY1tZXRhAAAAAAAAAChoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAbGliYXZpZgAAAAAOcGl0bQAAAAAAAQAAACxpbG9jAAAAAEQAAAIAAQAAAAEAAAHDAAAAHgACAAAAAQAAAbEAAAASAAAAQmlpbmYAAAAAAAIAAAAaaW5mZQIAAAAAAQAAYXYwMUNvbG9yAAAAABppbmZlAgAAAAACAABhdjAxQWxwaGEAAAAAGmlyZWYAAAAAAAAADmF1eGwAAgABAAEAAADDaXBycAAAAJ1pcGNvAAAAFGlzcGUAAAAAAAAAAwAAAAIAAAAQcGl4aQAAAAADCAgIAAAADGF2MUOBQAgAAAAAE2NvbHJuY2x4AAIAAgAGgAAAAA5waXhpAAAAAAEIAAAADGF2MUOBABwAAAAAOGF1eEMAAAAAdXJuOm1wZWc6bXBlZ0I6Y2ljcDpzeXN0ZW1zOmF1eGlsaWFyeTphbHBoYQAAAAAeaXBtYQAAAAAAAAACAAEEAQKDBAACBAEFhgcAAAA4bWRhdBIACgUYBCsKgDIHGAAooQAQoBIACghYBCsECAgaQDIQGAAKKKKEAACwD1/PIKNeuA==";
const browserAlphaAvif = "AAAAHGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZgAAAY1tZXRhAAAAAAAAAChoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAbGliYXZpZgAAAAAOcGl0bQAAAAAAAQAAACxpbG9jAAAAAEQAAAIAAQAAAAEAAAHdAAAAQQACAAAAAQAAAbEAAAAsAAAAQmlpbmYAAAAAAAIAAAAaaW5mZQIAAAAAAQAAYXYwMUNvbG9yAAAAABppbmZlAgAAAAACAABhdjAxQWxwaGEAAAAAGmlyZWYAAAAAAAAADmF1eGwAAgABAAEAAADDaXBycAAAAJ1pcGNvAAAAFGlzcGUAAAAAAAAAYAAAAEAAAAAQcGl4aQAAAAADCAgIAAAADGF2MUOBQAgAAAAAE2NvbHJuY2x4AAIAAgAGgAAAAA5waXhpAAAAAAEIAAAADGF2MUOBABwAAAAAOGF1eEMAAAAAdXJuOm1wZWc6bXBlZ0I6Y2ljcDpzeXN0ZW1zOmF1eGlsaWFyeTphbHBoYQAAAAAeaXBtYQAAAAAAAAACAAEEAQKDBAACBAEFhgcAAAB1bWRhdBIACgYYGW/+wqAyIBQAFFCAwdHChWD1TaRMtHif/DwO4er5HVYjB3FgDDuAEgAKCVgZb/7BAgIGkDIyFAAFFFFCAMG4n0P4QZBAGaUtnlzMstYvS06kJkjePg9Cy2quXtMggZsLjqi+RdtVdeA=";

function avifInput(encoded = opaqueAvif) {
  return { bytes: Uint8Array.from(atob(encoded), (byte) => byte.charCodeAt(0)), declaredContentType: "image/avif" };
}

function webpInput(animated = false) {
  const chunk = (type: string, data: number[]) => [type.charCodeAt(0), type.charCodeAt(1), type.charCodeAt(2), type.charCodeAt(3), data.length, 0, 0, 0, ...data, ...(data.length & 1 ? [0] : [])];
  const payload = [..."WEBP"].map((char) => char.charCodeAt(0)).concat(chunk("VP8L", [0x2f, 2, 0x40, 0, 0]), ...(animated ? [chunk("ANIM", [0, 0, 0, 0, 0, 0])]: []));
  return { bytes: Uint8Array.from([...'RIFF'].map((char) => char.charCodeAt(0)).concat([payload.length, 0, 0, 0], payload)), declaredContentType: "image/webp" };
}

function boxTypeOffset(bytes: Uint8Array, type: string): number {
  const encodedType = new TextEncoder().encode(type);
  for (let offset = 0; offset <= bytes.byteLength - encodedType.byteLength; offset += 1) {
    if (encodedType.every((byte, index) => bytes[offset + index] === byte)) return offset;
  }
  throw new Error(`Missing fixture box ${type}`);
}

describe("browser-compressed AVIF uploads", () => {
  it.each([
    [opaqueAvif, 3, 2, 308, "cb03a35586a0e2c4e196a3774d76fd5d84a588216b11e8245b2751804d0c1ff3"],
    [transparentAvif, 3, 2, 481, "5cc843b60d138481b1a8c78e0069208188200efa78127d86268d9e157c38f870"],
    [browserAlphaAvif, 96, 64, 542, "8cf980d26df09aa881a38ac6aee2022efea6d7e8aca062026fbcbce99a3cc22e"],
  ])("extracts dimensions and hashes the encoder's payload", async (encoded, width, height, byteLength, sha256) => {
    const input = avifInput(encoded);
    const padded = new Uint8Array(byteLength + 4);
    padded.set(input.bytes, 2);
    input.bytes = padded.subarray(2, -2);

    await expect(validateCompressedImage(input)).resolves.toEqual({
      bytes: input.bytes, contentType: "image/avif", width, height, byteLength, sha256,
    });
  });

  it("rejects a mismatched content type and a file containing only the AVIF brand", async () => {
    const input = avifInput();
    await expect(validateCompressedImage({ ...input, declaredContentType: "image/png" }))
      .rejects.toMatchObject({ code: "unsupported_or_mismatched_media_type", status: 415 });
    await expect(validateCompressedImage({ ...input, bytes: input.bytes.subarray(0, 28) }))
      .rejects.toMatchObject({ code: "invalid_avif_image", status: 415 });
  });

  it("returns a distinct unsupported-image code for oversized SVG uploads", async () => {
    await expect(validateCompressedImage({ bytes: new Uint8Array(20_000), declaredContentType: "image/svg+xml" }, { maxUploadBytes: 16_000 }))
      .rejects.toMatchObject({ code: "unsupported_image_type", status: 415 });
  });

  it("rejects truncated data and invalid AV1 stream framing", async () => {
    const input = avifInput();
    await expect(validateCompressedImage({ ...input, bytes: input.bytes.subarray(0, -1) }))
      .rejects.toMatchObject({ code: "invalid_avif_image", status: 415 });
    input.bytes.fill(0, boxTypeOffset(input.bytes, "mdat") + 4);
    await expect(validateCompressedImage(input))
      .rejects.toMatchObject({ code: "invalid_avif_image", status: 415 });
  });

  it("applies explicitly configured byte and dimension limits", async () => {
    const input = avifInput();
    await expect(validateCompressedImage(input, { maxUploadBytes: 307 }))
      .rejects.toMatchObject({ code: "invalid_media_size", status: 413 });
    await expect(validateCompressedImage(input, { maxPixels: 5 }))
      .rejects.toMatchObject({ code: "image_dimensions_exceed_policy", status: 413 });
    await expect(validateCompressedImage(input, { maxWidth: 2 }))
      .rejects.toMatchObject({ code: "image_dimensions_exceed_policy", status: 413 });
  });

  it("accepts a still WebP with validated RIFF, WEBP, VP8X and dimensions", async () => {
    await expect(validateCompressedImage(webpInput())).resolves.toMatchObject({ contentType: "image/webp", width: 3, height: 2 });
  });

  it("rejects WebP MIME/signature mismatches, malformed chunks, truncation, animation and limits", async () => {
    const input = webpInput();
    await expect(validateCompressedImage({ ...input, declaredContentType: "image/avif" })).rejects.toMatchObject({ code: "unsupported_or_mismatched_media_type" });
    await expect(validateCompressedImage({ ...input, bytes: input.bytes.subarray(0, -1) })).rejects.toMatchObject({ code: "invalid_webp_image" });
    await expect(validateCompressedImage(webpInput(true))).rejects.toMatchObject({ code: "invalid_webp_image" });
    await expect(validateCompressedImage(input, { maxWidth: 2 })).rejects.toMatchObject({ code: "image_dimensions_exceed_policy" });
  });
});
