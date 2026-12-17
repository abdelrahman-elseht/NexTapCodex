// Covers the owner's fixed template groups, preview URL and one time template save request.
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { chooseOwnerTemplate } from "@/apps/owner/api";
import { templateContactNote, templatePreviewPath, TemplateChoices } from "@/apps/owner/plan-template";

describe("owner template picker", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("renders four groups in order with all 16 swatches", () => {
    const html = renderToStaticMarkup(<TemplateChoices locale="en" selected="classic" onSelect={() => undefined} />);
    const labels = ["Calm &amp; classic", "Playful &amp; bold", "Street &amp; poster", "Bright &amp; blue"];
    const positions = labels.map((label) => html.indexOf(label));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(html.match(/<section/g)).toHaveLength(4);
    expect(html.match(/data-template=/g)).toHaveLength(16);
    expect(html).toContain('data-template="classic" aria-pressed="true"');
  });

  it("builds the preview iframe path using the selected template and app language", () => {
    expect(templatePreviewPath("business one", "espresso", "ar")).toBe("/owner/businesses/business%20one/site-template-preview/espresso?lang=ar");
  });

  it("locks all swatches after the pick and shows the contact note in both languages", () => {
    const html = renderToStaticMarkup(<TemplateChoices locale="en" selected="espresso" disabled onSelect={() => undefined} />);
    expect(html.match(/ disabled=""/g)).toHaveLength(16);
    expect(templateContactNote("en")).toBe("Your template is set. To change it, contact NexTap.");
    expect(templateContactNote("ar")).toContain("تواصل مع NexTap");
  });

  it("sends one template PUT with the current brand revision", async () => {
    const fetcher = vi.fn<(url: URL, init: RequestInit) => Promise<Response>>().mockResolvedValue(Response.json({ revision: 18 }));
    vi.stubGlobal("fetch", fetcher);
    await chooseOwnerTemplate("business one", "espresso", 17);
    expect(fetcher.mock.calls.map(([url, request]) => [url.pathname, request.method, request.body])).toEqual([
      ["/owner/businesses/business%20one/site-template", "PUT", JSON.stringify({ expectedRevision: 17, siteTemplateId: "espresso" })],
    ]);
  });
});
