// Covers the owner plan display, the one-time palette chooser and its preview, and the palette save request at the HTTP boundary.
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PaletteChoices, PalettePreview, PaletteSet, readableTextOn, saveOwnerPalette, type Palette } from "@/apps/owner/plan-palette";
import { PlanDetails, type PlanUsage } from "@/apps/owner/plan-usage";

const businessId = "business one";
const tierTwoPlan: PlanUsage = {
  tier: 2,
  revision: 3,
  imageUsage: 79,
  imageLimit: 100,
  entitlements: { catalog: true, cart: false },
};

function renderPlan(plan: PlanUsage) {
  return renderToStaticMarkup(<PlanDetails businessId={businessId} locale="en" plan={plan} />);
}

describe("owner plan and usage", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    [79, "text-primary", null],
    [80, "text-amber-600", "You have used most of your image limit."],
    [100, "text-destructive", "Image limit reached. New uploads are blocked."],
    // over the limit after a move to a lower tier: edits still save, a new photo waits for removals (job 7 item 3)
    [102, "text-destructive", "Your page has 2 more photos than this plan allows. You can still edit it; to add a photo, remove 3 first."],
  ] as const)("shows the expected image usage state at %i%%", (imageUsage, color, warning) => {
    const markup = renderPlan({ ...tierTwoPlan, imageUsage });
    const meter = markup.match(/<svg\b[^>]*role="meter"[^>]*>[\s\S]*?<\/svg>/)?.[0];
    expect(meter).toBeDefined();
    expect(meter).toContain('aria-label="Images on your fullest page"');
    expect(meter).toContain('aria-valuemin="0"');
    expect(meter).toContain('aria-valuemax="100"');
    expect(meter).toContain(`aria-valuenow="${imageUsage}"`);
    expect(meter).toContain(`class="${color}"`);
    expect(meter).toContain(`>${imageUsage} / 100</text>`);
    if (warning) expect(markup).toContain(warning);
    expect(markup.includes('role="alert"')).toBe(warning !== null);
  });

  it("labels the meter as the fullest page's images and has no tier lock on colors", () => {
    const markup = renderPlan({ ...tierTwoPlan, tier: 1 });
    expect(markup).toContain("Images on your fullest page");
    expect(markup).not.toContain("Tier 3 and above");
  });

  const coast: Palette = { id: "coast", nameEn: "Coast", nameAr: "الساحل", primaryColor: "#0B3D5C", secondaryColor: "#F2E3B3", status: "active" };
  const sun: Palette = { id: "sun", nameEn: "Sun", nameAr: "شمس", primaryColor: "#FFD84D", secondaryColor: "#222222", status: "active" };

  it("shows one preview button per palette, named in the page language", () => {
    const en = renderToStaticMarkup(<PaletteChoices palettes={[coast, sun]} locale="en" onOpen={() => {}} />);
    expect(en.match(/data-palette="/g)).toHaveLength(2);
    expect(en).toContain('aria-label="Preview: Coast"');
    expect(en).toContain("You pick once");
    const ar = renderToStaticMarkup(<PaletteChoices palettes={[coast]} locale="ar" onOpen={() => {}} />);
    expect(ar).toContain("معاينة: الساحل");
  });

  it("previews the page in the palette with readable text on each colour", () => {
    expect(readableTextOn("#0B3D5C")).toBe("#ffffff");
    expect(readableTextOn("#FFD84D")).toBe("#111111");
    expect(readableTextOn("not a colour")).toBe("#ffffff");
    // the preview shows the colours guests get: a stored palette that fails the contrast check shows as its readable version
    const markup = renderToStaticMarkup(<PalettePreview palette={sun} locale="en" />);
    expect(markup).toContain("background-color:#5c4e1c;color:#ffffff");
    expect(markup).toContain("background-color:#cacaca;color:#111111");
    expect(renderToStaticMarkup(<PalettePreview palette={coast} locale="en" />)).toContain("background-color:#0B3D5C;color:#ffffff");
    expect(markup).toContain("Top picks");
    expect(markup).toContain("pp-demo");
  });

  it("after the pick shows the colours and the contact-NexTap line", () => {
    const markup = renderToStaticMarkup(<PaletteSet palette={coast} locale="en" />);
    expect(markup).toContain("Coast. Your colors are set. To change them, contact NexTap.");
    expect(renderToStaticMarkup(<PaletteSet palette={coast} locale="ar" />)).toContain("تواصل مع NexTap");
  });

  it("saves the chosen palette with the brand revision in the PUT body", async () => {
    const brand = { paletteId: "default", revision: 17 };
    const savedBrand = { paletteId: "coast", revision: 18 };
    const fetcher = vi.fn<(url: URL, init: RequestInit) => Promise<Response>>()
      .mockResolvedValue(Response.json(savedBrand));
    vi.stubGlobal("fetch", fetcher);

    await expect(saveOwnerPalette(businessId, "coast", brand)).resolves.toEqual(savedBrand);

    expect(fetcher.mock.calls.map(([url, request]) => [url.pathname, request.method, request.body])).toEqual([
      ["/owner/businesses/business%20one/palette", "PUT", JSON.stringify({ paletteId: "coast", expectedRevision: 17 })],
    ]);
  });
});
