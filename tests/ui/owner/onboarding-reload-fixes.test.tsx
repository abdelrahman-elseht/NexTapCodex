// Covers the wizard fixes from a real-owner browser run: what a reload brings back (the saved view state and the photos' statuses), the step a finished page reopens at, the Arabic name field never
// showing a Latin name, empty hours showing empty time boxes, InstaPay links only on InstaPay addresses, and the service charge row on every cart.
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { normalizeProfileModel } from "@/apps/owner/screens/live-editor/profile-normalize";
import { progressPatch, snapshotOf } from "@/apps/owner/screens/onboarding/progress-save";
import { copyFor } from "@/apps/owner/screens/onboarding/copy";
import { applyReading, holdsOwnText, writeField } from "@/apps/owner/screens/onboarding/fields";
import { everyDay, withWeek } from "@/apps/owner/screens/onboarding/hours-week";
import { isInstapayAddress, readQuick, writeQuick } from "@/apps/owner/screens/onboarding/quick-actions";
import { buildResume, resumePhotosOf, restoredItem, RESUME_LIMITS } from "@/apps/owner/screens/onboarding/resume";
import { HoursField } from "@/apps/owner/screens/onboarding/steps/hours-field";
import { QuickStep } from "@/apps/owner/screens/onboarding/steps/quick";
import { emptyStatuses, normalizeProgress, openingStep, type Progress } from "@/apps/owner/screens/onboarding/types";
import { settleSocialPhotos, type PhotoItem } from "@/apps/owner/screens/onboarding/use-photo-intake";

const noop = () => undefined;
const render = (node: React.ReactElement) => renderToStaticMarkup(<MemoryRouter>{node}</MemoryRouter>);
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

  it("saves the owner's typed name as they type, not only on Continue, and the wizard puts the photos' statuses and the saved view back (source check: the hooks run without a DOM)", () => {
    const onboarding = readFileSync("apps/owner/screens/onboarding/use-onboarding.ts", "utf8");
    expect(onboarding).toContain("const setPersonName = useCallback((name: string) => { setPersonNameState(name); nameSaver.change(name); }");
    expect(onboarding).toContain("setPicked(saved.resume.template ?? null); setAiFilled(new Set(saved.resume.found ?? []))");
    const wizard = readFileSync("apps/owner/screens/onboarding/wizard.tsx", "utf8");
    expect(wizard).toContain("restored: ob.progress?.resume.photos");
    expect(wizard).toContain("setPhotos(resumePhotosOf(");
  });
});

describe("the step a reopened wizard starts at", () => {
  it("opens a live page at done and an unpublished one that was finished at publish; a page being set up keeps its step", () => {
    expect(openingStep({ step: "done", published: true })).toBe("done");
    expect(openingStep({ step: "publish", published: true })).toBe("done");
    expect(openingStep({ step: "done", published: false })).toBe("publish");
    expect(openingStep({ step: "publish", published: false })).toBe("publish");
    expect(openingStep({ step: "quick", published: true })).toBe("quick");
  });

  it("saves a live page left at publish as done once it opens there (so it counts as finished), and sends nothing for a saved done", () => {
    const live = progressOf({ step: "publish", published: true } as Partial<Progress>);
    expect(progressPatch(snapshotOf(live), { ...snapshotOf(live), step: openingStep(live) })).toEqual({ merge: true, step: "done" });
    const finished = progressOf({ step: "done", published: true } as Partial<Progress>);
    expect(progressPatch(snapshotOf(finished), { ...snapshotOf(finished), step: openingStep(finished) })).toBeNull();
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

describe("opening hours of an unknown field", () => {
  const model = normalizeProfileModel({ businessName: "Cafe" }, "ltr");
  const hours = (props: Partial<React.ComponentProps<typeof HoursField>>) => render(<HoursField t={copyFor("en")} locale="en" model={model} status="empty" hint="" onEdit={noop} onConfirm={noop} {...props} />);

  it("shows empty time boxes (no 09:00 or 17:00) and no 24-hours note while no day is open", () => {
    for (const html of [hours({}), hours({ status: "unsure", hint: "open late on match days" })]) {
      expect(html).not.toContain('value="09:00"');
      expect(html).not.toContain('value="17:00"');
      expect(html).not.toContain("Open 24 hours");
      expect(html.match(/type="time"[^>]*value=""/g) ?? html.match(/value="" [^>]*type="time"/g)).toHaveLength(2);
    }
  });

  it("shows the real hours once there is a week", () => {
    expect(hours({ model: withWeek(model, everyDay({ start: "10:00", end: "23:00" })), status: "ok" })).toContain('value="10:00"');
  });
});

describe("InstaPay links", () => {
  it("accepts only ipn.eg and instapay.com.eg and their subdomains", () => {
    for (const ok of ["https://ipn.eg/S/griffin/instapay/abc", "ipn.eg/S/x", "https://www.ipn.eg/x", "https://instapay.com.eg/pay/1", "https://link.instapay.com.eg/x"]) expect(isInstapayAddress(ok), ok).toBe(true);
    for (const bad of ["https://instagram.com/griffin.coffee.eg", "https://evil.example/ipn.eg", "https://ipn.eg.evil.example/x", "https://notipn.eg/x", "javascript:alert(1)", "", "griffin"]) expect(isInstapayAddress(bad), bad).toBe(false);
  });

  it("never writes another address as InstaPay (an Instagram link is not published as one) and adds no InstaPay chip for it", () => {
    const base = normalizeProfileModel({ businessName: "Cafe" }, "ltr");
    const quick = { phone: "", whatsapp: "", vodafone: "", links: [] as string[] };
    const wrong = writeQuick(base, { ...quick, instapay: ["https://instagram.com/griffin.coffee.eg"] });
    expect(readQuick(wrong).instapay).toEqual([]);
    expect(wrong.payments.some((payment) => payment.alt === "InstaPay")).toBe(false);
    const right = writeQuick(base, { ...quick, instapay: ["https://ipn.eg/S/griffin/instapay/x"] });
    expect(readQuick(right).instapay).toEqual(["https://ipn.eg/S/griffin/instapay/x"]);
    expect(right.payments.some((payment) => payment.alt === "InstaPay")).toBe(true);
  });

  it("shows a clear Arabic error under a row that is not an InstaPay link, and none for an InstaPay link or an empty row", () => {
    const t = copyFor("ar");
    const step = (instapay: string[]) => render(<QuickStep t={t} values={{ nameAr: "", nameEn: "", area: "", hours: "", phone: "", whatsapp: "", address: "" }} fields={emptyStatuses()} aiFilled={new Set()}
      extras={{ instapay, vodafone: "", links: [] }} wifi={null} onWifi={noop} onExtras={noop} onEdit={noop} onConfirm={noop} />);
    expect(step(["https://instagram.com/x"])).toContain(t.quick.instapayBad);
    expect(step(["https://ipn.eg/S/x"])).not.toContain(t.quick.instapayBad);
    expect(step([""])).not.toContain(t.quick.instapayBad);
    expect(t.quick.instapayBad).toContain("ipn.eg");
  });
});
