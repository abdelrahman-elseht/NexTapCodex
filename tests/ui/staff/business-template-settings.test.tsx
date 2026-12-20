import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "@/apps/shared/locale";
import { BrandSettingsEditor } from "@/apps/staff/features/screens/business-settings";
import { staffApi } from "@/apps/staff/features/staff-api";
import { republishNote } from "@/apps/staff/features/staff-wording";
import { siteTemplates } from "@/workers/phase1-foundation/src/domain/site-templates";

vi.mock("@/apps/staff/features/staff-state", async (original) => ({
  ...(await original<typeof import("@/apps/staff/features/staff-state")>()),
  useRequest: (_load: unknown, key: string) => ({
    state: { status: "success", data: key.startsWith("brand-photos:") ? { assets: [] } : { palettes: [{ id: "default", nameEn: "Default", nameAr: "افتراضي", primaryColor: "#490f24", secondaryColor: "#e7dac3", status: "active", revision: 1 }] } },
    reload: vi.fn(),
  }),
}));

const value = (siteTemplateId: string | null = null, ownerTemplateChosenAt: string | null = null) => ({
  revision: 1, paletteId: "default", logoAssetId: null, coverAssetId: null, siteTemplateId, ownerTemplateChosenAt,
});

function render(locale: "en" | "ar" = "en", template: string | null = null, ownerPickedAt: string | null = null) {
  return renderToStaticMarkup(<LocaleProvider locale={locale}><BrandSettingsEditor value={value(template, ownerPickedAt)} businessId="biz" locale={locale} onStatus={() => undefined} onSaved={() => undefined} /></LocaleProvider>);
}

// The palette radios are the only inputs named brand-palette; scope disabled checks to that tag.
const paletteRadio = (html: string) => html.match(/<input[^>]*name="brand-palette"[^>]*>/)?.[0] ?? "";

describe("staff business page template settings", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("renders Classic first, then the four ordered groups with 36 templates", () => {
    const html = render();
    const classic = html.indexOf(">Classic</option>");
    const groupLabels = ["Calm &amp; classic", "Playful &amp; bold", "Street &amp; poster", "Bright &amp; blue"];
    expect(classic).toBeGreaterThan(-1);
    const groupPositions = groupLabels.map((label) => html.indexOf(`<optgroup label="${label}">`));
    expect(groupPositions.every((position) => position > classic)).toBe(true);
    expect(groupPositions).toEqual([...groupPositions].sort((a, b) => a - b));
    expect(siteTemplates.filter((template) => template.id !== "classic")).toHaveLength(36);
    expect((html.match(/<option value="(?!classic)[^"]+"/g) ?? []).length).toBe(36);
  });

  it("renders English template names and Arabic group labels in Arabic locale", () => {
    const html = render("ar");
    // Template names are English in every language, kept left-to-right inside the Arabic page.
    expect(html).toContain('<option value="espresso" dir="ltr">Espresso</option>');
    expect(html).toContain("قالب الصفحة");
    expect(html).toContain("هادئ وكلاسيكي");
    expect(html).toContain("مرح وجريء");
    expect(html).toContain("شارع وملصق");
    expect(html).toContain("مشرق وأزرق");
  });

  it("sends the selected template ID in the staff brand PUT", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { revision: 2 } }), { status: 200 }));
    vi.stubGlobal("fetch", fetcher);
    await staffApi.saveBrand("biz", { expectedRevision: 1, paletteId: "default", logoAssetId: null, coverAssetId: null, siteTemplateId: "espresso" });
    // The api client passes a URL object (base origin + path), so check the URL suffix and the parsed body.
    const [url, init] = fetcher.mock.calls[0] ?? [];
    expect(String(url)).toMatch(/\/admin\/businesses\/biz\/brand$/);
    expect(init?.method).toBe("PUT");
    expect(JSON.parse(String(init?.body)).siteTemplateId).toBe("espresso");
  });

  it("sends null for Classic and renders the palette enabled", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { revision: 2 } }), { status: 200 }));
    vi.stubGlobal("fetch", fetcher);
    await staffApi.saveBrand("biz", { expectedRevision: 1, paletteId: "default", logoAssetId: null, coverAssetId: null, siteTemplateId: null });
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body)).siteTemplateId).toBeNull();
    const html = render();
    expect(html).not.toContain("The template&#x27;s colours are used");
    expect(paletteRadio(html)).toContain('name="brand-palette"');
    expect(paletteRadio(html)).not.toContain('disabled=""');
  });

  it("disables palette controls and shows the template colour note for a non-classic template", () => {
    const html = render("en", "espresso");
    // SSR escapes the apostrophe as &#x27;.
    expect(html).toContain("The template&#x27;s colours are used");
    expect(paletteRadio(html)).toContain('disabled=""');
    expect(paletteRadio(html)).toContain('checked=""');
    expect(republishNote("en")).toContain("next publish");
  });

  it("shows when the owner picked a template", () => {
    expect(render("en", "espresso", "2026-12-16T12:00:00.000Z")).toContain("Owner picked on");
  });
});
