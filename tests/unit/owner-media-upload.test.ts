import { describe, expect, it, vi } from "vitest";
import { OWNER_MEDIA_MAX_BYTES, prepareOwnerMediaUpload } from "../../apps/owner/media-upload";
import type { OwnerMediaUploadError } from "../../apps/owner/media-upload";

const jpeg = () => new File([new Uint8Array([1, 2, 3])], "portrait.jpeg", { type: "image/jpeg" });
const encoded = (size: number, fileName = "portrait.avif") => ({
  blob: new Blob([new Uint8Array(size)], { type: "image/avif" }),
  fileName, width: 32, height: 24, quality: 38, format: "image/avif" as const,
});

describe("owner media upload preprocessing", () => {
  it("uploads the highest-fit AVIF response within the 16,000-byte ceiling", async () => {
    const compress = vi.fn().mockResolvedValue(encoded(15_999));
    const result = await prepareOwnerMediaUpload(jpeg(), compress);
    expect(compress).toHaveBeenCalledOnce();
    expect(result.name).toBe("portrait.avif");
    expect(result.type).toBe("image/avif");
    expect(result.size).toBeLessThanOrEqual(OWNER_MEDIA_MAX_BYTES);
  });

  it("keeps an already-small AVIF without invoking the encoder", async () => {
    const file = new File([new Uint8Array(120)], "badge.avif", { type: "image/avif" });
    const compress = vi.fn();
    await expect(prepareOwnerMediaUpload(file, compress)).resolves.toBe(file);
    expect(compress).not.toHaveBeenCalled();
  });

  it("reports compressor and worker failures without producing an upload file", async () => {
    await expect(prepareOwnerMediaUpload(jpeg(), async () => { throw new Error("worker failed"); }, async () => null))
      .rejects.toMatchObject<Partial<OwnerMediaUploadError>>({ reason: "compression_failed" });
  });

  it("rejects output over the hard limit and mismatched MIME output", async () => {
    await expect(prepareOwnerMediaUpload(jpeg(), async () => encoded(16_001), async () => null))
      .rejects.toMatchObject<Partial<OwnerMediaUploadError>>({ reason: "too_large" });
    await expect(prepareOwnerMediaUpload(jpeg(), async () => ({ ...encoded(100), format: "image/png" as "image/avif" }), async () => null))
      .rejects.toMatchObject<Partial<OwnerMediaUploadError>>({ reason: "compression_failed" });
  });

  it("falls back to bounded native WebP only when AVIF is unusable", async () => {
    const webp = new Blob([new Uint8Array(15_000)], { type: "image/webp" });
    const result = await prepareOwnerMediaUpload(jpeg(), async () => { throw new Error("worker failed"); }, async () => webp);
    expect(result.name).toBe("portrait.webp");
    expect(result.type).toBe("image/webp");
    expect(result.size).toBeLessThanOrEqual(OWNER_MEDIA_MAX_BYTES);
  });

  it("rejects a browser canvas MIME fallback or WebP over the upload cap", async () => {
    const avif = async () => { throw new Error("worker failed"); };
    await expect(prepareOwnerMediaUpload(jpeg(), avif, async () => new Blob(["wrong"], { type: "image/png" })))
      .rejects.toMatchObject<Partial<OwnerMediaUploadError>>({ reason: "compression_failed" });
    await expect(prepareOwnerMediaUpload(jpeg(), avif, async () => new Blob([new Uint8Array(16_001)], { type: "image/webp" })))
      .rejects.toMatchObject<Partial<OwnerMediaUploadError>>({ reason: "too_large" });
  });

  it("runs the native WebP fallback in a worker with bounded pixel and byte limits", async () => {
    const webp = new Blob([new Uint8Array(100)], { type: "image/webp" });
    let workerOptions: unknown;
    let message: unknown;
    class MockWorker {
      onmessage: ((event: MessageEvent<{ blob: Blob }>) => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(_url: URL, options: unknown) { workerOptions = options; }
      postMessage(value: unknown) {
        message = value;
        queueMicrotask(() => this.onmessage?.({ data: { blob: webp } } as MessageEvent<{ blob: Blob }>));
      }
      terminate() {}
    }
    vi.stubGlobal("Worker", MockWorker);
    vi.stubGlobal("OffscreenCanvas", class {});
    try {
      const result = await prepareOwnerMediaUpload(jpeg(), async () => { throw new Error("AVIF unavailable"); });
      expect(result.type).toBe("image/webp");
      expect(workerOptions).toEqual({ type: "module" });
      expect(message).toMatchObject({ maxBytes: 16_000, maxPixels: 12_000_000 });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("returns a clear unsupported error instead of using a main-thread canvas", async () => {
    vi.stubGlobal("Worker", undefined);
    vi.stubGlobal("OffscreenCanvas", undefined);
    try {
      await expect(prepareOwnerMediaUpload(jpeg(), async () => { throw new Error("AVIF unavailable"); }))
        .rejects.toMatchObject<Partial<OwnerMediaUploadError>>({ reason: "unsupported" });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
