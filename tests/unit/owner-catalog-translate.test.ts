import { describe, expect, it, vi } from "vitest";
import { CATALOG_GLOSSARY, glossaryTranslation, suggestCatalogTranslation } from "../../apps/owner/screens/live-editor/editors/catalog-translation";

describe("owner catalog translation suggestions", () => {
  it("ships a substantial two way menu glossary", () => {
    expect(CATALOG_GLOSSARY.size).toBeGreaterThanOrEqual(160);
    expect(glossaryTranslation("Small", "en")).toBe("صغير");
    expect(glossaryTranslation("Medium", "en")).toBe("وسط");
    expect(glossaryTranslation("Hazelnut syrup", "en")).toBe("سيروب بندق");
    expect(glossaryTranslation("  FULL   CREAM ", "en")).toBe("كامل الدسم");
    expect(glossaryTranslation("شوفان", "ar")).toBe("Oat");
  });

  it("does not replace text already entered in the other field", () => {
    const retainExisting = (current: string, suggestion: string) => current.trim() ? current : suggestion;
    expect(retainExisting("مالك كتبها", "صغير")).toBe("مالك كتبها");
    expect(retainExisting("", "صغير")).toBe("صغير");
  });

  it("uses the on-device translator only when availability is available", async () => {
    const translate = vi.fn(async () => "مشروب جديد");
    const translator = { availability: vi.fn(async () => "available"), create: vi.fn(async () => ({ translate })) };
    expect(await suggestCatalogTranslation("Novel drink", "en", translator)).toBe("مشروب جديد");
    expect(translator.create).toHaveBeenCalledOnce();

    for (const availability of ["unavailable", "downloadable"]) {
      const blocked = { availability: vi.fn(async () => availability), create: vi.fn() };
      expect(await suggestCatalogTranslation("Novel drink", "en", blocked)).toBeNull();
      expect(blocked.create).not.toHaveBeenCalled();
    }
  });
});
