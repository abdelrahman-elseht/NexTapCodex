// Covers preparing a photo ahead in the one-tap check (onboarding/upload-photo.ts prepareAhead, browser check 2026-12-22: the first Confirm waited
// about 70 s on a 4x slower CPU while the photo's two AVIF files were made at the tap): a photo prepared while the owner looks at it is uploaded as it
// is at Confirm, never prepared twice; a preparation that failed is done again at the upload; another slot is prepared for that slot.
import { beforeEach, describe, expect, it, vi } from "vitest";

const prepared: Array<{ name: string; slot: string }> = [];
let failNext = false;
vi.mock("@/apps/owner/media-upload", () => ({
  prepareOwnerPhoto: async (file: File, slot: string) => {
    prepared.push({ name: file.name, slot });
    if (failNext) { failNext = false; throw new Error("no encoder"); }
    return { slot, photo: { blob: new Blob(["x"]), fileName: `${file.name}.avif` } };
  },
}));
const sent: string[] = [];
vi.mock("@/apps/owner/api", () => ({
  OwnerAccessError: class extends Error {},
  ownerPath: (_b: string, _p: string, path: string) => path,
  ownerRequest: async (path: string, init: { body: FormData }) => { sent.push(`${path}:${(init.body.get("photo") as File).name}`); return { id: "a1", contentType: "image/avif" }; },
}));
const { prepareAhead, uploadSlotPhoto } = await import("@/apps/owner/screens/onboarding/upload-photo");

beforeEach(() => { prepared.length = 0; sent.length = 0; failNext = false; });

describe("a photo prepared while the owner looks at it", () => {
  it("is uploaded at Confirm without being prepared again", async () => {
    const file = new File(["x"], "latte.jpg", { type: "image/jpeg" });
    await prepareAhead(file, "catalog");
    await prepareAhead(file, "catalog");
    expect(prepared).toEqual([{ name: "latte.jpg", slot: "catalog" }]);
    await uploadSlotPhoto("b", "p", file, "catalog");
    expect(prepared).toHaveLength(1);
    expect(sent).toEqual(["/media:latte.jpg.avif"]);
    // used once: a second upload of the same file prepares it again
    await uploadSlotPhoto("b", "p", file, "catalog");
    expect(prepared).toHaveLength(2);
  });

  it("is prepared again at the upload when the early try failed, and for its own slot when another was prepared", async () => {
    const file = new File(["x"], "cake.jpg", { type: "image/jpeg" });
    failNext = true;
    await prepareAhead(file, "catalog");
    await uploadSlotPhoto("b", "p", file, "catalog");
    expect(prepared.map((entry) => entry.slot)).toEqual(["catalog", "catalog"]);
    const other = new File(["x"], "room.jpg", { type: "image/jpeg" });
    await prepareAhead(other, "catalog");
    await uploadSlotPhoto("b", "p", other, "service");
    expect(prepared.slice(2).map((entry) => entry.slot)).toEqual(["catalog", "service"]);
  });
});
