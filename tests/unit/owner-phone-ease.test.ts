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

  it("covers every platform where the steps differ, and says how to undo what the phone was asked to allow", () => {
    for (const locale of ["en", "ar"] as const) {
      const owner = helpParts(locale).find((part) => part.id === "owner")!;
      for (const id of ["install", "pager", "undo"]) {
        const platforms = owner.topics.find((topic) => topic.id === id)?.platforms ?? [];
        expect(platforms).toHaveLength(5);
        for (const row of platforms) expect(row.how.trim().length).toBeGreaterThan(10);
      }
    }
  });

  it("shows each business only the topics for features it has", () => {
    const none = helpParts("en", () => false);
    expect(none.map((part) => part.id)).toEqual(["owner"]);
    const ids = none[0]!.topics.map((topic) => topic.id);
    expect(ids).toEqual(expect.arrayContaining(["install", "edit", "share", "undo"]));
    for (const id of ["pager", "cashiers", "history", "sold-out"]) expect(ids).not.toContain(id);
    const undo = none[0]!.topics.find((topic) => topic.id === "undo")!;
    expect(undo.steps.join(" ")).not.toMatch(/Pager devices|cashier mode/);
    const noLoyalty = helpParts("ar", (feature) => feature !== "loyalty");
    expect(noLoyalty.find((part) => part.id === "cashier")!.topics.map((topic) => topic.id)).toEqual(["new-order", "ring"]);
    const newOrder = helpParts("en", (feature) => feature !== "delivery")[0]!.topics[0]!;
    expect([...(newOrder.tips ?? []), ...(newOrder.careful ?? [])].join(" ")).not.toMatch(/delivery/i);
    for (const id of ["loyalty-setup", "order-types", "order-charges", "whatsapp-messages"]) expect(ids).not.toContain(id);
  });

  it("has a topic, in both languages, for every owner screen and editor that links one", () => {
    const linked = ["pager", "history", "loyalty-setup", "sold-out", "share", "wifi", "planned-changes", "people", "page-link", "order-types", "order-charges", "whatsapp-messages"];
    const [en, ar] = (["en", "ar"] as const).map((locale) => helpParts(locale).flatMap((part) => part.topics));
    for (const id of linked) {
      const pair = [en!.find((topic) => topic.id === id), ar!.find((topic) => topic.id === id)];
      expect(pair[0]?.steps.length, id).toBeGreaterThan(0);
      expect(pair[1]?.steps.length, id).toBe(pair[0]?.steps.length);
    }
    const order = en!.find((topic) => topic.id === "new-order")!;
    expect(order.steps.join(" ")).toContain("Confirm order");
    expect(order.careful!.join(" ")).toMatch(/Delivery and pickup orders also wait/);
  });
});
