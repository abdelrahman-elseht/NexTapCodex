// Covers the staff palette creator's first render (Dec 15): from a brand colour it shows the colours guests will see, the
// preview and every readability check, and saves only colours that pass. Excludes the server's own check
// (tests/integration/phase2-contracts/staff/profile-presentation.test.ts) and the colour maths (tests/unit/palette-colors.test.ts).
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PaletteChecks, PaletteCreator } from "@/apps/staff/features/palette-creator";
import type { StaffPalette } from "@/apps/staff/features/staff-api";
import { PALETTE_PAIRS, readablePalette } from "@/workers/phase1-foundation/src/domain/palette-colors";

const terracotta = { id: "terracotta", nameEn: "Terracotta", nameAr: "طوبي", primaryColor: "#a4502f", secondaryColor: "#e2b07a",
  status: "active", revision: 1 } as unknown as StaffPalette;

describe("staff palette creator", () => {
  it("shows a seeded palette that fails as the readable colours it will save, with the change explained", () => {
    const html = renderToStaticMarkup(<PaletteCreator palette={terracotta} locale="en" onDone={() => undefined} onCancel={() => undefined} />);
    expect(html).toContain("#793b23");
    expect(html).toContain("#e8c198");
    expect(html).toContain("The main colour is darkened from #a4502f to #793b23 so text reads on it.");
    expect(html).toContain(`All ${PALETTE_PAIRS.length} readability checks pass`);
    expect(html).toContain("Save changes");
    expect(html).not.toContain("can&#x27;t be made readable");
  });

  it("starts a new palette from one brand colour with a suggested accent", () => {
    const html = renderToStaticMarkup(<PaletteCreator palette={null} locale="en" onDone={() => undefined} onCancel={() => undefined} />);
    expect(html).toContain("Brand colour");
    expect(html).toContain("The accent is suggested from the brand colour.");
    expect(html).toContain("Create palette");
  });

  it("lists every pair by page, in Arabic too, and opens the list when one fails", () => {
    const failing = readablePalette("#a4502f", "#e2b07a").pairs.map((pair) => (pair.id === "accent-on-main" ? { ...pair, ratio: 2.85, passes: false } : pair));
    const html = renderToStaticMarkup(<PaletteChecks pairs={failing} locale="ar" />);
    expect(html).toContain("<details");
    expect(html).toContain(" open");
    expect(html).toContain("صفحة الزائر");
    expect(html).toContain("صفحة النادل");
    expect(html).toContain("2.85 / 4.5");
  });
});
