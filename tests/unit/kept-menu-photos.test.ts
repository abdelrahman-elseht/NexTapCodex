// Covers sending each menu photo once (plan item 1): the Worker keeps a photo's bytes under the business and their hash (bot/kept-photos.ts), and the owner
// app sends a photo it already sent as its hashes only, sending every photo again when the Worker no longer has one (api.ts readMenuPhotos).
import { describe, expect, it, vi } from "vitest";
import { keepPhotos, keptPhoto, sha256Hex } from "../../workers/phase1-foundation/src/bot/kept-photos";
import type * as OwnerApiModule from "../../apps/owner/api";
type OwnerApi = typeof OwnerApiModule;

const posted = vi.hoisted(() => ({ bodies: [] as unknown[], answers: [] as Array<"ok" | "needed"> }));
vi.mock("@/apps/owner/api", async (original) => {
  const real = await original<OwnerApi>();
  return { ...real, ownerPost: async (_b: string, _p: string, _path: string, body: unknown) => {
    posted.bodies.push(body);
    if (posted.answers.shift() === "needed") throw new real.OwnerConflictError("photos_needed");
    return { rows: [], csv: "", images: [], reviewed: true, addOns: [], dropped: [] };
  } };
});
const { readMenuPhotos } = await import("../../apps/owner/screens/onboarding/api");

function fakeKv() {
  const store = new Map<string, ArrayBuffer>();
  return { store, kv: { put: async (key: string, value: ArrayBuffer) => { store.set(key, value); }, get: async (key: string) => store.get(key) ?? null } as never };
}
const bytes = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;

describe("kept menu photos (Worker)", () => {
  it("gives back the very bytes kept for that business only, and nothing for an unknown or altered photo", async () => {
    const { kv, store } = fakeKv();
    const photo = bytes("menu page one");
    const sha = await sha256Hex(photo);
    await keepPhotos(kv, "b1", [{ sha, bytes: photo }]);
    expect(new TextDecoder().decode(await keptPhoto(kv, "b1", sha) as ArrayBuffer)).toBe("menu page one");
    expect(await keptPhoto(kv, "b2", sha)).toBeNull();
    expect(await keptPhoto(kv, "b1", "0".repeat(64))).toBeNull();
    expect(await keptPhoto(kv, "b1", "not-a-hash")).toBeNull();
    store.set([...store.keys()][0]!, bytes("something else"));
    expect(await keptPhoto(kv, "b1", sha)).toBeNull();
  });
});

describe("menu photos sent once (owner app)", () => {
  const image = (id: string, sha: string) => ({ id, name: `${id}.jpg`, mimeType: "image/jpeg", dataBase64: "AAAA", sha256: sha });
  it("sends a photo already sent as its hash only, and every photo's bytes when the Worker asks for them", async () => {
    posted.bodies.length = 0;
    posted.answers.push("ok");
    await readMenuPhotos("b", "p", [image("a", "a".repeat(64)), image("b", "b".repeat(64))], new Set(["a".repeat(64)]));
    const first = posted.bodies[0] as { images: Array<Record<string, unknown>> };
    expect(first.images[0]).toEqual({ id: "a", name: "a.jpg", mimeType: "image/jpeg", sha256: "a".repeat(64) });
    expect(first.images[1]!.dataBase64).toBe("AAAA");
    posted.bodies.length = 0;
    posted.answers.push("needed", "ok");
    await readMenuPhotos("b", "p", [image("a", "a".repeat(64))], new Set(["a".repeat(64)]));
    expect((posted.bodies[1] as { images: Array<Record<string, unknown>> }).images[0]!.dataBase64).toBe("AAAA");
  });
});
