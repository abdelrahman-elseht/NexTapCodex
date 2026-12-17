import { describe, expect, it } from "vitest";
import { BUSINESS_TYPE_WORDING, businessTypeLabels, withBusinessTypeWording } from "../../workers/phase1-foundation/src/domain/business-type-wording";
import type { VisitorMessages } from "../../workers/phase1-foundation/src/domain/profile-visitor-settings";
import { PAGE_LABELS, isPlainLabel, validateProfileLabels, type LabelId } from "../../workers/phase1-foundation/src/domain/profile-labels";
import { effectiveOrderModes, getBusinessTypePreset, listBusinessTypePresets, presetOrderModes } from "../../workers/phase1-foundation/src/domain/profile-presentation";
import { renderSitePage } from "../../workers/phase1-foundation/src/profile-ui/site/render-site-page";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";

describe("business type presets", () => {
  it("has wording for every type, within each label's limit, and the owner's own validation passes it", () => {
    for (const preset of listBusinessTypePresets()) {
      const wording = BUSINESS_TYPE_WORDING[preset.id];
      expect(wording).toBeDefined();
      for (const [id, words] of Object.entries(wording.labels ?? {}) as Array<[LabelId, { en: string; ar: string }]>) {
        for (const text of [words.en, words.ar]) {
          expect(text.length).toBeLessThanOrEqual(PAGE_LABELS[id].max);
          expect(isPlainLabel(text)).toBe(true);
        }
      }
      expect(() => validateProfileLabels({ labels: businessTypeLabels(preset.id, "en") })).not.toThrow();
      expect(() => validateProfileLabels({ labels: businessTypeLabels(preset.id, "ar") })).not.toThrow();
    }
  });

  it("orders pharmacy and supermarket by delivery only and starts profile-only types on tier 1", () => {
    expect(presetOrderModes(getBusinessTypePreset("pharmacy"))).toEqual(["delivery"]);
    expect(presetOrderModes(getBusinessTypePreset("supermarket"))).toEqual(["delivery"]);
    const tiers = Object.fromEntries(listBusinessTypePresets().map((preset) => [preset.id, preset.suggestedPlanTier]));
    expect(tiers).toMatchObject({ clinic: "T1", office: "T1", restaurant: "T2", pharmacy: "T2" });
  });

  it("offers the whole preset when the stored selection has nothing in common with it", () => {
    expect(effectiveOrderModes({ fulfilmentModes: ["delivery"] }, ["pickup"])).toEqual(["delivery"]);
    expect(effectiveOrderModes({ fulfilmentModes: ["dine_in", "pickup", "delivery"] }, ["pickup"])).toEqual(["pickup"]);
  });

  it("fills only what the owner left unset or blank, and leaves general pages as they were", () => {
    const model = withBusinessTypeWording({ language: "ar", labels: { bookNow: " ", menuTitle: "كلامي" }, visitorMessages: {} as VisitorMessages }, "pharmacy");
    expect(model.labels?.bookNow).toBe("اطلب الآن");
    expect(model.labels?.menuTitle).toBe("كلامي");
    expect(model.visitorMessages?.bookNow).toContain("{service}");
    const general = { language: "en", labels: {} };
    expect(withBusinessTypeWording(general, "general")).toBe(general);
  });

  it("shows the type's search hint, buttons and order types on the guest page", () => {
    const preset = getBusinessTypePreset("pharmacy");
    const html = renderSitePage({ ...northsideDemoProfile, presentation: { preset, palette: { primary: "#491024", secondary: "#D7AD58" } } });
    expect(html).toContain('placeholder="Search medicines and products"');
    expect(html).toContain("Order now");
    const data = JSON.parse(html.match(/id="nextap-site-data">([^<]*)</)?.[1] ?? "{}") as { settings: { orderModes: Array<{ id: string }> } };
    expect(data.settings.orderModes.map((mode) => mode.id)).toEqual(["delivery"]);
  });
});
