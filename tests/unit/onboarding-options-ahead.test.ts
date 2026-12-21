// Covers the options step's suggestions asked ahead (P14, apps/owner/screens/onboarding/use-options.ts): the calls start once per catalog, and they are
// reused only while the sections and item names are the same, so an edit on the catalog check step asks again.
import { describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ addOns: 0, prep: 0 }));
vi.mock("../../apps/owner/screens/onboarding/api", () => ({
  suggestAddOns: async () => { calls.addOns += 1; return []; },
  suggestPrepTimes: async () => { calls.prep += 1; return []; },
  finishAddOns: async () => [],
}));
const { askAhead, inputsOf } = await import("../../apps/owner/screens/onboarding/use-options");

const product = (id: string, title: string) => ({ id, productCode: id, title: { en: title, ar: title }, options: [], priceMinor: 100, visible: true, priceVisible: true, categoryIds: ["c1"] });
const catalog = (title: string) => ({ revision: 1, categories: [{ id: "c1", title: { en: "Waffles", ar: "وافل" } }], products: [product("a", title)] }) as never;
const ctx = { businessId: "b", pageId: "p", locale: "en" } as never;

describe("options suggestions asked ahead", () => {
  it("asks each suggestion once and keys the calls by the sections and names", async () => {
    const ahead = askAhead(ctx, catalog("Nutella waffle"), "en");
    await Promise.all([ahead.suggestions, ahead.times]);
    expect(calls).toEqual({ addOns: 1, prep: 1 });
    expect(inputsOf(catalog("Nutella waffle"), "en").key).toBe(ahead.key);
    expect(inputsOf(catalog("Lotus waffle"), "en").key).not.toBe(ahead.key);
  });
});
