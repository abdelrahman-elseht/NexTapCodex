// Guards the note that keeps the Customer view honest about empty parts: it names what customers won't see yet and offers
// a way to add it.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SampleNote, missingList } from "@/apps/owner/screens/live-editor/sample-note";

const note = (samples: string[], locale: "en" | "ar" = "en") => renderToStaticMarkup(
  <SampleNote locale={locale} samples={new Set(samples)} onAdd={() => undefined} />,
);

describe("live editor sample note", () => {
  it("says nothing when no part is empty", () => {
    expect(note([])).toBe("");
  });

  it("names the missing parts, with a way to add them", () => {
    const html = note(["profile-hero", "opening-hours", "branches", "faq", "gallery"]);
    expect(html).toContain("Customers won&#x27;t see Business details, Opening hours, Branches and 2 more until you add them.");
    expect(html).toContain("<button");
    expect(note(["about", "faq"], "ar")).toContain("لن يرى العملاء");
  });

  it("joins short lists naturally", () => {
    expect(missingList(["about"], "en")).toBe("About");
    expect(missingList(["about", "faq"], "en")).toBe("About and FAQs");
  });
});
