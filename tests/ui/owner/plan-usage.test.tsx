// Covers the owner plan display and the palette save request at the HTTP boundary.
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { saveOwnerPalette } from "@/apps/owner/plan-palette";
import { PlanDetails, type PlanUsage } from "@/apps/owner/plan-usage";

const businessId = "business one";
const tierTwoPlan: PlanUsage = {
  tier: 2,
  revision: 3,
  imageUsage: 79,
  imageLimit: 100,
  entitlements: { catalog: true, cart: false, canChoosePalette: false },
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
  ] as const)("shows the expected image usage state at %i%%", (imageUsage, color, warning) => {
    const markup = renderPlan({ ...tierTwoPlan, imageUsage });
    const meter = markup.match(/<svg\b[^>]*role="meter"[^>]*>[\s\S]*?<\/svg>/)?.[0];
    expect(meter).toBeDefined();
    expect(meter).toContain('aria-label="Images used"');
    expect(meter).toContain('aria-valuemin="0"');
    expect(meter).toContain('aria-valuemax="100"');
    expect(meter).toContain(`aria-valuenow="${imageUsage}"`);
    expect(meter).toContain(`class="${color}"`);
    expect(meter).toContain(`>${imageUsage} / 100</text>`);
    if (warning) expect(markup).toContain(warning);
    expect(markup.includes('role="alert"')).toBe(warning !== null);
  });

  it.each([
    [2, false],
    [3, true],
  ] as const)("shows brand color controls only when entitled on Tier %i", (tier, canChoosePalette) => {
    const markup = renderPlan({
      ...tierTwoPlan, tier, entitlements: { catalog: true, cart: true, canChoosePalette },
    });
    expect(markup.includes("Brand colors")).toBe(canChoosePalette);
    expect(markup.includes("Color choice is available on Tier 3 and above.")).toBe(!canChoosePalette);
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
