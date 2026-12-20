// Covers the owner wizard's browser-run fixes at 390 px: the publish sheet never offers "publish without them" when that would leave the page
// below the Worker's publish minimum, the menu step opens on the photos read at welcome (also when the reading ends later), the wizard opens in
// Arabic and keeps the language the owner chose, the style cards (name wraps, chip on its own line, loading in turns) and the English day chips.
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { DAY_NAMES } from "@/apps/owner/screens/live-editor/editors/hours-model";
import { normalizeProfileModel } from "@/apps/owner/screens/live-editor/profile-normalize";
import { validatePublishableProfile } from "@/workers/phase1-foundation/src/domain/profile-validation";
import { copyFor } from "@/apps/owner/screens/onboarding/copy";
import { contactMinimumMet, missingWithoutReds, publishMissing } from "@/apps/owner/screens/onboarding/fields";
import { createFrameGate } from "@/apps/owner/screens/onboarding/frame-gate";
import { DAY_CHIP_NAMES, everyDay, withWeek } from "@/apps/owner/screens/onboarding/hours-week";
import { LANGUAGE_KEY, rememberWizardLanguage, wizardLanguage } from "@/apps/owner/screens/onboarding/language";
import { publishSheet } from "@/apps/owner/screens/onboarding/sheets";
import { HoursField } from "@/apps/owner/screens/onboarding/steps/hours-field";
import { MenuStep, menuOpensIn, type MenuUpload } from "@/apps/owner/screens/onboarding/steps/menu";
import { StyleCard } from "@/apps/owner/screens/onboarding/template-cards";
import { emptyStatuses, type FieldStatuses } from "@/apps/owner/screens/onboarding/types";
import { photosWaiting } from "@/apps/owner/screens/onboarding/use-photo-intake";

const noop = () => undefined;
const on = { review: noop, without: noop, publish: noop, cancel: noop };
const render = (node: React.ReactElement) => renderToStaticMarkup(<MemoryRouter>{node}</MemoryRouter>);
const withContact = (contact: { phone: string; whatsapp: string }, businessName = "Cafe") => normalizeProfileModel({ businessName, language: "ar", contact }, "rtl");
const statuses = (change: Partial<FieldStatuses>): FieldStatuses => ({ ...emptyStatuses(), nameAr: "ok", nameEn: "ok", ...change });

describe("publish sheet and the Worker's publish minimum", () => {
  it("offers only Review, with the values to confirm, when clearing the reds leaves no phone or WhatsApp number", () => {
    const model = withContact({ phone: "01000000000", whatsapp: "01000000000" });
    const fields = statuses({ phone: "unsure", whatsapp: "unsure" });
    const blocked = missingWithoutReds(model, fields);
    expect(blocked).toEqual(["contact"]);
    for (const locale of ["ar", "en"] as const) {
      const sheet = publishSheet(copyFor(locale), { reds: 2, url: "x", busy: false, blocked }, on);
      const t = copyFor(locale);
      expect(sheet.actions.map((action) => action.label)).toEqual([t.publish.review, t.cancel]);
      expect(sheet.body).toBe(t.publish.mustConfirm(["contact"]));
    }
    expect(copyFor("en").publish.mustConfirm(["contact"])).toBe("Confirm your phone or WhatsApp number before publishing.");
    expect(copyFor("ar").publish.mustConfirm(["contact"])).toBe("لازم تأكّد رقم الاتصال أو واتساب قبل ما ننشر.");
    expect(copyFor("en").publish.mustConfirm(["name", "contact"])).toBe("Confirm your business name and a phone or WhatsApp number before publishing.");
    expect(copyFor("ar").publish.mustConfirm(["name", "contact"])).toBe("لازم تأكّد اسم النشاط ورقم الاتصال أو واتساب قبل ما ننشر.");
  });

  it("keeps both choices when a confirmed number or name stays after the reds are cleared", () => {
    const model = withContact({ phone: "01000000000", whatsapp: "01000000000" });
    expect(missingWithoutReds(model, statuses({ phone: "unsure" }))).toEqual([]);
    expect(missingWithoutReds(model, statuses({ whatsapp: "unsure" }))).toEqual([]);
    const sheet = publishSheet(copyFor("ar"), { reds: 1, url: "x", busy: false, blocked: [] }, on);
    expect(sheet.actions.map((action) => action.label)).toEqual(["راجعهم", "انشر من غيرهم", copyFor("ar").cancel]);
  });

  it("asks for the name when the only name is unconfirmed", () => {
    const model = withContact({ phone: "01000000000", whatsapp: "" });
    expect(missingWithoutReds(model, statuses({ nameAr: "unsure", nameEn: "unsure" }))).toEqual(["name"]);
  });

  it("uses the Worker's own publish check, so the two never disagree", () => {
    const cases = [withContact({ phone: "", whatsapp: "" }), withContact({ phone: " ", whatsapp: "010" }), withContact({ phone: "010", whatsapp: "" }), withContact({ phone: "010", whatsapp: "010" }, " ")];
    for (const model of cases) {
      let workerAccepts = true;
      try { validatePublishableProfile(model); } catch { workerAccepts = false; }
      expect(contactMinimumMet(model)).toBe(workerAccepts);
      expect(publishMissing(model).length === 0).toBe(workerAccepts);
    }
  });
});

describe("menu step hand-off from the welcome step", () => {
  const upload: MenuUpload = { reading: { csv: "name,price\nTea,10", rows: [], images: [{ imageId: "a", status: "menu_read", rows: 1 }], reviewed: true }, names: ["menu.jpg"] };
  const ctx = { businessId: "b1", pageId: "p1", locale: "ar" as const };

  it("opens on the review when the welcome reading is there, and on the wait while it is still running", () => {
    expect(menuOpensIn({ upload, waiting: false, aiAvailable: true })).toBe("review");
    expect(menuOpensIn({ upload: null, waiting: true, aiAvailable: true })).toBe("waiting");
    expect(menuOpensIn({ upload: null, waiting: false, aiAvailable: true })).toBe("choose");
    expect(menuOpensIn({ upload: null, waiting: false, aiAvailable: false })).toBe("manual");
  });

  it("shows the reading, not the photo chooser, while the welcome photos are being read", () => {
    const t = copyFor("en");
    const html = render(<MenuStep t={t} ctx={ctx} aiAvailable waiting onSaved={noop} />);
    expect(html).toContain(t.menu.reading);
    expect(html).not.toContain(t.menu.choose);
    expect(render(<MenuStep t={copyFor("ar")} ctx={ctx} aiAvailable waiting onSaved={noop} />)).toContain(copyFor("ar").menu.reading);
  });

  it("shows each welcome photo's rows when the reading is done", () => {
    const t = copyFor("en");
    const html = render(<MenuStep t={t} ctx={ctx} aiAvailable onSaved={noop} upload={upload} />);
    expect(html).toContain("menu.jpg");
    expect(html).toContain(t.menu.rows(1));
    expect(html).not.toContain(t.menu.choose);
  });

  it("counts photos as being read from the moment they are added, until a reading starts on them", () => {
    expect(photosWaiting({ ai: true, count: 2, key: "p1,p2", started: "" })).toBe(true);
    expect(photosWaiting({ ai: true, count: 2, key: "p1,p2", started: "p1,p2" })).toBe(false);
    expect(photosWaiting({ ai: true, count: 3, key: "p1,p2,p3", started: "p1,p2" })).toBe(true);
    expect(photosWaiting({ ai: true, count: 0, key: "", started: "p1" })).toBe(false);
    expect(photosWaiting({ ai: false, count: 2, key: "p1,p2", started: "" })).toBe(false);
  });
});

describe("wizard language", () => {
  const store = (initial: Record<string, string> = {}) => {
    const data = { ...initial };
    return { data, getItem: (key: string) => data[key] ?? null, setItem: (key: string, value: string) => { data[key] = value; } };
  };

  it("opens in Arabic on a first visit and after a reload, and keeps the language the owner chose", () => {
    const saved = store();
    expect(wizardLanguage(saved)).toBe("ar");
    rememberWizardLanguage(saved, "en");
    expect(saved.data[LANGUAGE_KEY]).toBe("en");
    expect(wizardLanguage(saved)).toBe("en");
    rememberWizardLanguage(saved, "ar");
    expect(wizardLanguage(saved)).toBe("ar");
  });

  it("falls back to Arabic when the browser has no storage or refuses it", () => {
    expect(wizardLanguage(null)).toBe("ar");
    const refusing = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
    expect(wizardLanguage(refusing)).toBe("ar");
    expect(() => rememberWizardLanguage(refusing, "en")).not.toThrow();
  });
});

describe("page step: style cards and hours chips", () => {
  const target = { businessId: "b1", pageId: "p1" };

  it("puts the closest-colours chip on its own line under the preview and lets the name wrap", () => {
    const t = copyFor("en");
    const html = render(<StyleCard id="espresso" t={t} target={target} nonce={1} picked={false} closest />);
    const chip = html.indexOf(t.styles.closest);
    const name = html.indexOf("Espresso");
    expect(chip).toBeGreaterThan(-1);
    expect(chip).toBeLessThan(name);
    const nameTag = html.slice(html.lastIndexOf("<bdi", name), name);
    expect(nameTag).not.toContain("truncate");
    expect(nameTag).toContain("break-words");
    const chipTag = html.slice(html.lastIndexOf("<span", chip), chip);
    expect(chipTag).toContain("justify-self-start");
  });

  it("waits for the draft to be saved before a card loads its page", () => {
    const t = copyFor("ar");
    const html = render(<StyleCard id="olive" t={t} target={target} nonce={0} ready={false} picked={false} />);
    expect(html).toContain(t.styles.loading);
    expect(html).not.toContain("site-thumb");
  });

  it("loads at most two thumbnails at a time and starts the next as one finishes", async () => {
    const gate = createFrameGate(2);
    const freed: Array<() => void> = [];
    const started: number[] = [];
    [1, 2, 3, 4].forEach((n) => void gate.acquire().then((release) => { started.push(n); freed.push(release); }));
    await Promise.resolve();
    expect(started).toEqual([1, 2]);
    expect(gate.waiting()).toBe(2);
    freed[0]!();
    freed[0]!();
    await Promise.resolve();
    expect(started).toEqual([1, 2, 3]);
    freed[1]!();
    await Promise.resolve();
    expect(started).toEqual([1, 2, 3, 4]);
    expect(gate.active()).toBe(2);
  });

  it("names the day chips in short English and the existing Arabic day names", () => {
    expect(DAY_CHIP_NAMES.en).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
    expect(DAY_CHIP_NAMES.ar).toEqual(DAY_NAMES.ar);
    expect(DAY_CHIP_NAMES.en.every((name) => name.length <= 3)).toBe(true);
    const model = withWeek(normalizeProfileModel({ businessName: "Cafe", language: "en" }, "ltr"), everyDay({ start: "09:00", end: "17:00" }));
    const html = render(<HoursField t={copyFor("en")} locale="en" model={model} status="ok" hint="" onEdit={noop} onConfirm={noop} />);
    expect(html).toContain(">Wed</button>");
    expect(html).not.toContain(">Wednesday</button>");
    expect(html).toContain('aria-label="Wednesday"');
    const arabic = render(<HoursField t={copyFor("ar")} locale="ar" model={model} status="ok" hint="" onEdit={noop} onConfirm={noop} />);
    expect(arabic).toContain(">الأربعاء</button>");
  });
});
