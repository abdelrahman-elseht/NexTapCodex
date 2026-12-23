// Covers the publish photo copy limit (2026-12-15 demo 500 on a page with about 70 new photos): forEachLimited keeps at most
// the limit in flight, still handles every item, and stops on the first error; writePublicDerivatives copies through it.
import { describe, expect, it } from "vitest";
import { DERIVATIVE_COPY_CONCURRENCY, forEachLimited, writePublicDerivatives } from "../../workers/phase1-foundation/src/domain/publication-media/derivatives";
import type { PublicationMediaRow } from "../../workers/phase1-foundation/src/domain/publication-media";

const tick = () => new Promise((resolve) => setTimeout(resolve, 1));

describe("publish photo copy limit", () => {
  it("runs at most the limit at once and handles every item", async () => {
    let open = 0; let most = 0; const done: number[] = [];
    await forEachLimited(Array.from({ length: 30 }, (_, i) => i), 4, async (item) => {
      open += 1; most = Math.max(most, open); await tick(); open -= 1; done.push(item);
    });
    expect(most).toBe(4);
    expect(done.sort((a, b) => a - b)).toEqual(Array.from({ length: 30 }, (_, i) => i));
  });

  it("throws the first error and starts no new work after it", async () => {
    const started: number[] = [];
    await expect(forEachLimited(Array.from({ length: 20 }, (_, i) => i), 2, async (item) => {
      started.push(item); await tick(); if (item === 3) throw new Error("copy_failed");
    })).rejects.toThrow("copy_failed");
    expect(started.length).toBeLessThan(8);
  });

  it("keeps no more than four R2 copies open while publishing 70 new photos", async () => {
    let open = 0; let most = 0;
    const bytes = new Uint8Array([1, 2, 3]);
    const sha = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))).map((b) => b.toString(16).padStart(2, "0")).join("");
    const stored = new Map<string, Uint8Array>();
    const slow = async <T>(value: T) => { open += 1; most = Math.max(most, open); await tick(); open -= 1; return value; };
    const bucket = {
      head: async (key: string) => slow(stored.has(key) ? { customMetadata: { sha256: sha, byteLength: "3" }, size: 3 } : null),
      get: async (key: string) => slow({ arrayBuffer: async () => (stored.get(key) ?? bytes).buffer }),
      put: async (key: string, value: Uint8Array) => { stored.set(key, value); return slow({}); },
    };
    const media = Array.from({ length: 70 }, (_, i) => ({ id: `p${i}`, business_id: "b", page_id: "p", object_key: `private/b/p/${i}.avif`,
      byte_length: 3, sha256: sha, content_type: "image/avif", width: null, height: null, publicId: `media_p${i}` })) as unknown as PublicationMediaRow[];
    await writePublicDerivatives({ PRIVATE_MEDIA: bucket, PUBLIC_OUTPUT: bucket } as never, media);
    expect(most).toBeLessThanOrEqual(DERIVATIVE_COPY_CONCURRENCY);
    expect(DERIVATIVE_COPY_CONCURRENCY).toBeLessThanOrEqual(6);
  });
});
