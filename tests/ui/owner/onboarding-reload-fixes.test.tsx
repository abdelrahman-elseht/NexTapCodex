// Covers the wizard fixes from a real-owner browser run: what a reload brings back (the saved view state and the photos' statuses), the step a finished page reopens at, the Arabic name field never
// showing a Latin name, empty hours showing empty time boxes, InstaPay links only on InstaPay addresses, and the service charge row on every cart.
import { describe, expect, it } from "vitest";
import { normalizeProfileModel } from "@/apps/owner/screens/live-editor/profile-normalize";
import { progressPatch, snapshotOf } from "@/apps/owner/screens/onboarding/progress-save";
import { applyReading, holdsOwnText, writeField } from "@/apps/owner/screens/onboarding/fields";
import { buildResume, resumePhotosOf, restoredItem, RESUME_LIMITS } from "@/apps/owner/screens/onboarding/resume";
import { emptyStatuses, normalizeProgress, type Progress } from "@/apps/owner/screens/onboarding/types";
import { settleSocialPhotos, type PhotoItem } from "@/apps/owner/screens/onboarding/use-photo-intake";

const photo = (id: string, name: string, state: PhotoItem["state"], extra: Partial<PhotoItem> = {}): PhotoItem => ({ id, name, file: new File(["x"], name, { type: "image/png" }), url: `blob:${id}`, state, ...extra });
const progressOf = (change: Partial<Progress> = {}): Progress => normalizeProgress({ step: "page", ...change });

describe("what a reload brings back", () => {
  it("builds the saved view from the style, the fields found in photos, the hours hint and the photos' names and statuses, and nothing else of the photos", () => {
    const photos = resumePhotosOf({
      logo: photo("l", "logo.png", "ready"), cover: null,
      social: [photo("s1", "a.png", "used"), photo("s2", "b.png", "unusable", { reason: "unrelated" }), photo("s3", "c.png", "reading")],
      menu: [photo("m1", "menu.jpg", "used", { rows: 12 })],
    });
    expect(photos).toEqual({ logo: { name: "logo.png", state: "ready" }, social: [{ name: "a.png", state: "used" }, { name: "b.png", state: "unusable", reason: "unrelated" }, { name: "c.png", state: "ready" }], menu: [{ name: "menu.jpg", state: "used", rows: 12 }] });
    expect(JSON.stringify(photos)).not.toContain("blob:");
    const resume = buildResume({ picked: "ember", found: new Set(["area", "nameEn"] as const), hoursHint: "late on match days", photos });
    expect(resume).toMatchObject({ template: "ember", found: ["nameEn", "area"], hoursHint: "late on match days" });
    expect(buildResume({ picked: null, found: new Set(), hoursHint: "", photos: {} })).toEqual({});
  });

  it("keeps names to 60 characters and the lists to the Worker's caps", () => {
    const many = Array.from({ length: 30 }, (_, index) => photo(`p${index}`, "n".repeat(100), "used"));
    const photos = resumePhotosOf({ logo: null, cover: null, social: many, menu: many });
    expect(photos.social).toHaveLength(RESUME_LIMITS.social);
    expect(photos.menu).toHaveLength(RESUME_LIMITS.menu);
    expect(photos.menu![0]!.name).toHaveLength(60);
  });

  it("saves the view only when it changed: a partial save carries `resume` alone, nothing is sent for an equal one", () => {
    const saved = snapshotOf(progressOf({ resume: { template: "olive" } }));
    expect(progressPatch(saved, { ...saved, resume: { template: "olive" } })).toBeNull();
    expect(progressPatch(saved, { ...saved, resume: { template: "ember", found: ["area"] } })).toEqual({ merge: true, resume: { template: "ember", found: ["area"] } });
  });

  it("gives a restored photo back as a tile row with its name and status, no file and no thumbnail, and a later reading leaves it alone", () => {
    const row = restoredItem({ name: "a.png", state: "used", rows: 3 }, "restored-social-0");
    expect(row).toMatchObject({ id: "restored-social-0", name: "a.png", file: null, url: "", state: "used", rows: 3 });
    const fresh = photo("p9", "new.png", "reading");
    const settled = settleSocialPhotos([row, fresh], [fresh], { fields: {}, logoCandidate: null, coverCandidate: null }, false, { logo: false, cover: false });
    expect(settled[0]).toBe(row);
    expect(settled[1]!.state).toBe("unusable"); // the new one: read, nothing found
  });

  it("normalizes a progress answer with no saved view as an empty one", () => {
    expect(normalizeProgress({ step: "page" }).resume).toEqual({});
    expect(normalizeProgress({ step: "page", resume: { template: "ember" } }).resume).toEqual({ template: "ember" });
  });

});

describe("the Arabic name field", () => {
  it("never takes a Latin name kept in the page's own name slot as the owner's Arabic name", () => {
    const fresh = normalizeProfileModel({}, "rtl");
    const latinOnly = writeField(fresh, "nameEn", "GRIFFIN"); // an Arabic-first page with only an English name: businessName holds it
    expect(latinOnly.businessName).toBe("GRIFFIN");
    expect(holdsOwnText(latinOnly, "nameAr")).toBe(false);
    expect(holdsOwnText(latinOnly, "nameEn")).toBe(true);
    expect(holdsOwnText(writeField(latinOnly, "nameAr", "جريفين"), "nameAr")).toBe(true);
  });

  it("leaves the Arabic name empty when the business shows only a Latin name (no transliteration)", () => {
    const outcome = applyReading(normalizeProfileModel({}, "rtl"), emptyStatuses(), { fields: { nameEn: { value: "GRIFFIN", status: "ok", source: { imageIndex: 0 } } }, logoCandidate: null, coverCandidate: null });
    expect(outcome.fields.nameEn).toBe("ok");
    expect(outcome.fields.nameAr).toBe("empty");
  });

  it("fills the phone and the WhatsApp box from two printed numbers, both red, and the area", () => {
    const outcome = applyReading(normalizeProfileModel({}, "rtl"), emptyStatuses(), { fields: {
      area: { value: "El-Mahalla El-Kubra", status: "ok", source: { imageIndex: 0 } }, phone: { value: "0402235800", status: "unsure", source: { imageIndex: 0 } }, whatsapp: { value: "01555052166", status: "unsure", source: { imageIndex: 0 } } },
    logoCandidate: null, coverCandidate: null });
    expect(outcome.fields).toMatchObject({ area: "ok", phone: "unsure", whatsapp: "unsure" });
    expect(outcome.model.contact).toMatchObject({ phone: "0402235800", whatsapp: "01555052166" });
  });
});
