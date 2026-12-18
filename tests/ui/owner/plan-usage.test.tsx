// Covers the owner plan display, the one-time palette chooser and how it paints the owner's own page preview, and the palette save request at the HTTP boundary.
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PaletteChoices, PaletteSet, paintPreview, saveOwnerPalette, type Palette } from "@/apps/owner/plan-palette";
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

  it("shows one button per palette, named in the page language, with the tried one pressed", () => {
    const en = renderToStaticMarkup(<PaletteChoices palettes={[coast, sun]} locale="en" selected="sun" onSelect={() => {}} />);
    expect(en.match(/data-palette="/g)).toHaveLength(2);
    expect(en).toContain('aria-label="Preview: Coast"');
    expect(en).toContain('data-palette="coast" aria-pressed="false"');
    expect(en).toContain('data-palette="sun" aria-pressed="true"');
    expect(en).toContain("see your page in it below. You pick once");
    const ar = renderToStaticMarkup(<PaletteChoices palettes={[coast]} locale="ar" onSelect={() => {}} />);
    expect(ar).toContain("معاينة: الساحل");
  });

  /** The bit of a preview frame's document that paintPreview touches: the html tag's attributes, the head and its style tags. */
  function previewDocument(style: string) {
    const attributes = new Map<string, string>([["style", style]]);
    const styles: { textContent: string; attrs: Set<string>; remove: () => void }[] = [];
    const root = {
      getAttribute: (name: string) => attributes.get(name) ?? null,
      setAttribute: (name: string, value: string) => void attributes.set(name, value),
      hasAttribute: (name: string) => attributes.has(name),
      removeAttribute: (name: string) => void attributes.delete(name),
    };
    const doc = {
      documentElement: root,
      head: { appendChild: (element: (typeof styles)[number]) => styles.push(element) },
      createElement: () => {
        const element = { textContent: "", attrs: new Set<string>(), setAttribute: (name: string) => element.attrs.add(name), remove: () => styles.splice(styles.indexOf(element), 1) };
        return element;
      },
      querySelectorAll: () => styles.filter((element) => element.attrs.has("data-owner-palette")),
    };
    return { doc: doc as unknown as Document, style: () => attributes.get("style"), styles };
  }

  it("paints the owner's own page preview in a tried palette as the guest page renders it, and puts it back", () => {
    const page = previewDocument("background-color:#490f24");
    paintPreview(page.doc, coast);
    expect(page.style()).toContain("background-color:#0b3d5c;--primary:#0b3d5c;--accent:#f2e3b3;");
    expect(page.styles).toHaveLength(1);
    expect(page.styles[0]!.textContent).toContain('[fill="#490F24" i]{fill:var(--primary)}');
    // a stored palette that fails the contrast check shows as its readable version, as guests get it
    paintPreview(page.doc, sun);
    expect(page.style()).toContain("--primary:#5c4e1c;--accent:#cacaca");
    expect(page.styles).toHaveLength(1);
    // the template's own palette adds nothing: only the page colour, as the default page renders
    paintPreview(page.doc, { primaryColor: "#491024", secondaryColor: "#D7AD58" });
    expect(page.style()).toBe("background-color:#490f24");
    expect(page.styles).toHaveLength(0);
    paintPreview(page.doc, coast);
    paintPreview(page.doc, null);
    expect(page.style()).toBe("background-color:#490f24");
    expect(page.styles).toHaveLength(0);
  });

  it("repaints a page that already carries a palette from the server without keeping its old colours", () => {
    const page = previewDocument("background-color:#0b3d5c;--primary:#0b3d5c;--accent:#f2e3b3;--ink:#072639");
    paintPreview(page.doc, { primaryColor: "#491024", secondaryColor: "#D7AD58" });
    expect(page.style()).toBe("background-color:#490f24");
    paintPreview(page.doc, null);
    expect(page.style()).toBe("background-color:#0b3d5c;--primary:#0b3d5c;--accent:#f2e3b3;--ink:#072639");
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
