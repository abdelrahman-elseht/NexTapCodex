// Phone-ease batch 1 (Dec 12): daily order work leads the owner menu, and the How to use guide has the same topics in
// both languages with no empty lines, and only accepts well-formed video ids.
import { describe, expect, it } from "vitest";
import { navGroups } from "@/apps/owner/workspace";
import { helpParts } from "@/apps/owner/help/content";

describe("owner menu order", () => {
  it("puts Order history, Loyalty stamps and Pager devices first on a page that takes orders", () => {
    for (const locale of ["en", "ar"] as const) {
      const groups = navGroups("b", "p", locale, true);
      expect(groups[0]?.items.map((item) => item.id)).toEqual(["order-history", "loyalty", "pager-devices"]);
      const ids = groups.flatMap((group) => group.items.map((item) => item.id));
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids).toContain("help");
    }
  });
  it("has no Orders group on a page without the pager", () => {
    const ids = navGroups("b", "p", "en", false).flatMap((group) => group.items.map((item) => item.id));
    expect(ids).not.toContain("order-history");
    expect(ids[0]).toBe("overview");
  });
});

describe("How to use guide", () => {
  it("has the same parts and topics in English and Arabic, with no empty text", () => {
    const en = helpParts("en");
    const ar = helpParts("ar");
    expect(en.map((part) => part.id)).toEqual(["cashier", "owner"]);
    expect(ar.map((part) => part.topics.map((topic) => topic.id))).toEqual(en.map((part) => part.topics.map((topic) => topic.id)));
    for (const part of [...en, ...ar]) {
      for (const topic of part.topics) {
        for (const line of [topic.title, ...topic.steps, ...(topic.careful ?? []), ...(topic.tips ?? [])]) expect(line.trim().length).toBeGreaterThan(3);
        expect(topic.steps.length).toBeGreaterThan(0);
      }
    }
    for (const topic of ar.flatMap((part) => part.topics)) expect(topic.title).toMatch(/[؀-ۿ]/);
  });
});
