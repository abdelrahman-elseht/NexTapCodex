import { describe, expect, it } from "vitest";
import { normalizeProfileModel } from "@/apps/owner/screens/live-editor/profile-normalize";
import { previewKeys } from "@/apps/owner/screens/onboarding/use-preview-nonce";
// Each wizard preview load is a save and a full render on the Worker (run 3: 285 renders in one setup), so a frame loads again only when what it
// shows changed: the About never reloads a frame, and the style cards reload only for a new logo, cover or page language.

const model = (change: Record<string, unknown> = {}) => normalizeProfileModel({ businessName: "Griffin", language: "ar", about: { heading: "عن المكان", body: "قهوة" }, ...change }, "rtl");

describe("wizard preview loads", () => {
  it("does not reload any frame while the owner types the About", () => {
    const before = previewKeys(model());
    const after = previewKeys(model({ about: { heading: "عن المكان", body: "قهوة مختصة وفطار" } }));
    expect(after).toEqual(before);
  });

  it("reloads the hero for a name, but not the style cards", () => {
    const before = previewKeys(model());
    const after = previewKeys(model({ businessName: "Griffin Cafe" }));
    expect(after.page).not.toBe(before.page);
    expect(after.cards).toBe(before.cards);
  });

  it("reloads the hero and the style cards for a new logo or cover", () => {
    const before = previewKeys(model());
    expect(previewKeys(model({ logo: { src: "", alt: "logo", mediaAssetId: "a1" } })).cards).not.toBe(before.cards);
    expect(previewKeys(model({ cover: { src: "", alt: "cover", mediaAssetId: "c1" } })).page).not.toBe(before.page);
  });
});
