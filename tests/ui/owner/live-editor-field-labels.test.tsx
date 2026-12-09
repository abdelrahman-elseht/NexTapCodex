// Guards visible input labels in the owner fields reported as unnamed during usability testing.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CardItemEditor } from "@/apps/owner/screens/live-editor/editors/card-item-editor";
import { ReviewEditor } from "@/apps/owner/screens/live-editor/editors/review-editor";
import { normalizeProfileModel } from "@/apps/owner/screens/live-editor/profile-normalize";

const ctx = { businessId: "b", pageId: "p", locale: "en" as const };

function expectNamedFields(html: string) {
  const ids = [...html.matchAll(/<(?:input|textarea)\b[^>]*\bid="([^"]+)"/g)].map((match) => match[1]);
  expect(ids.length).toBeGreaterThan(0);
  for (const id of ids) expect(html).toMatch(new RegExp(`<label[^>]*for="${id}"`));
}

describe("live editor field labels", () => {
  it("associates visible labels with every Top picks input", () => {
    const model = normalizeProfileModel({ topPicks: [{ id: "pick", name: "Coffee", description: "", price: "", image: { src: "/photo.webp", alt: "Coffee" } }] }, "ltr");
    const html = renderToStaticMarkup(<CardItemEditor ctx={ctx} model={model} section="top-picks" index={0} onChange={() => undefined} />);
    expectNamedFields(html);
    expect(html).toContain("Second line (optional)");
  });

  it("associates visible labels with every Reviews text input", () => {
    const model = normalizeProfileModel({ testimonials: [{ quote: "Great", author: "Sam", rating: "5", note: "Regular" }] }, "ltr");
    const html = renderToStaticMarkup(<ReviewEditor ctx={ctx} model={model} index={0} onChange={() => undefined} />);
    expectNamedFields(html);
    expect(html).toContain("What the customer said");
    expect(html).toContain('aria-label="Rating"');
  });
});
