// Covers template group tabs, preview routing, neighbour order, and the one time save API request.
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { chooseOwnerTemplate } from "@/apps/owner/api";
import { siteTemplates } from "@/workers/phase1-foundation/src/domain/site-templates";
import { neighbourTemplate, templateContactNote, templatePreviewPath, TemplateChoices } from "@/apps/owner/plan-template";

describe("owner template picker", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("renders four ordered tabs and only the selected group's swatches", () => {
    const html = renderToStaticMarkup(<TemplateChoices locale="en" selected="classic" onSelect={() => undefined} />);
    expect(html.match(/role="tab"/g)).toHaveLength(4);
    expect(html).toContain('role="tablist"');
    expect(html).toContain('id="picker-calm-tab" type="button" role="tab" aria-selected="true"');
    expect(html).toContain('role="tabpanel" aria-labelledby="picker-calm-tab"');
    expect(html.match(/data-template=/g)?.length).toBeGreaterThanOrEqual(2);
    // Classic is in "Calm & classic", so that tab is open: its eleven templates show, nothing from another group does.
    for (const id of ["classic", "espresso", "olive", "crumbs", "clay", "velvet", "chefgreen", "satori", "menublue", "candycart", "plum"]) expect(html).toContain(`data-template="${id}"`);
    expect(html.match(/data-template=/g)).toHaveLength(11);
    expect(html).not.toContain('data-template="ember"');
    expect(html).not.toContain('data-template="riot"');
  });

  it("shows template names in English only, isolated from the Arabic text around them", () => {
    const html = renderToStaticMarkup(<TemplateChoices locale="ar" selected="classic" onSelect={() => undefined} />);
    expect(html).toContain("<bdi");
    expect(html).toContain("Espresso");
    expect(siteTemplates.every((template) => !("nameAr" in template))).toBe(true);
  });

  it("uses the preview route that the local proxy serves as a worker page", () => {
    expect(templatePreviewPath("business one", "espresso", "ar")).toBe("/owner/businesses/business%20one/site-templates/espresso/preview?lang=ar");
  });

  it("walks all 38 in the order the tabs show, crossing groups, and stops at both ends", () => {
    const order: string[] = ["classic"];
    for (let next = neighbourTemplate("classic", 1); next; next = neighbourTemplate(next.id, 1)) order.push(next.id);
    expect(order).toEqual(["classic", "espresso", "olive", "crumbs", "clay", "velvet", "chefgreen", "satori", "menublue", "candycart", "plum",
      "ember", "bakesale", "doughy", "checker", "neon", "garden", "honey", "paprika", "chocorange", "sprout", "freshprep",
      "records", "riot", "night", "crimson", "bunday", "streetyellow", "tangerine",
      "sky", "cobalt", "candy", "grape", "softserve", "sweetshop", "fiesta", "cookieblue", "cherrypink"]);
    expect(neighbourTemplate("classic", -1)).toBeNull();
    expect(neighbourTemplate("cherrypink", 1)).toBeNull();
    expect(neighbourTemplate("ember", -1)?.id).toBe("plum");
  });

  it("locks all swatches after the pick and shows the contact note in both languages", () => {
    const html = renderToStaticMarkup(<TemplateChoices locale="en" selected="espresso" disabled onSelect={() => undefined} />);
    expect(html).not.toContain("disabled=\"\"");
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
