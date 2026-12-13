// Guards the note that keeps Edit and Customer view honest about example content: Edit marks examples as placeholders,
// Customer view names what customers won't see yet and offers a way back to add it.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SampleNote, missingList } from "@/apps/owner/screens/live-editor/sample-note";
import type { PreviewMode } from "@/apps/owner/screens/live-editor/top-bar";

const note = (mode: PreviewMode, samples: string[], locale: "en" | "ar" = "en") => renderToStaticMarkup(
  <SampleNote locale={locale} mode={mode} samples={new Set(samples)} onAdd={() => undefined} />,
);

describe("live editor sample note", () => {
  it("says nothing when the page has no example content", () => {
    expect(note("edit", [])).toBe("");
    expect(note("customer", [])).toBe("");
  });

  it("marks examples as placeholders in Edit", () => {
    const html = note("edit", ["opening-hours"]);
    expect(html).toContain("Parts marked Example show sample content");
    expect(html).not.toContain("<button");
  });

  it("names the missing parts in Customer view, with a way to add them", () => {
    const html = note("customer", ["profile-hero", "opening-hours", "branches", "faq", "gallery"]);
    expect(html).toContain("Customers won&#x27;t see Business details, Opening hours, Branches and 2 more until you add them.");
    expect(html).toContain("Add in Edit");
    expect(note("customer", ["about", "faq"], "ar")).toContain("أضف في التعديل");
  });

  it("joins short lists naturally", () => {
    expect(missingList(["about"], "en")).toBe("About");
    expect(missingList(["about", "faq"], "en")).toBe("About and FAQs");
  });
});
