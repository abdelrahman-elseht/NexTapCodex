// A helper whose access was turned off (apps/owner/access-off/): known from the pages this phone saw them hold.
import { beforeEach, describe, expect, it, vi } from "vitest";

const business = (membershipKind: "owner" | "staff") => [{ businessId: "b1", name: "Northside", membershipKind, pages: [{ pageId: "p1" }] }];

async function fresh() {
  vi.resetModules();
  return import("@/apps/owner/access-off/store");
}

describe("access turned off", () => {
  beforeEach(() => {
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value); } });
  });

  it("is off once a page held as a helper leaves the list, also after the app is opened again", async () => {
    const first = await fresh();
    first.noteAccessList("sara@example.test", business("staff"));
    expect(first.isAccessOff("b1", "p1")).toBe(false);
    first.noteAccessList("sara@example.test", []);
    expect(first.isAccessOff("b1", "p1")).toBe(true);
    const again = await fresh();
    expect(again.isAccessOff("b1", "p1")).toBe(false); // nothing is known before a list arrives
    again.noteAccessList("sara@example.test", []);
    expect(again.isAccessOff("b1", "p1")).toBe(true);
    expect(again.wasHelper("sara@example.test")).toBe(true);
    again.noteAccessList("sara@example.test", business("staff"));
    expect(again.isAccessOff("b1", "p1")).toBe(false);
  });

  it("never counts an owner's page, another person's, or an address never held", async () => {
    const store = await fresh();
    store.noteAccessList("owner@example.test", business("owner"));
    store.noteAccessList("owner@example.test", []);
    expect(store.isAccessOff("b1", "p1")).toBe(false);
    expect(store.wasHelper("owner@example.test")).toBe(false);
    store.noteAccessList("sara@example.test", business("staff"));
    store.noteAccessList("omar@example.test", []);
    expect(store.isAccessOff("b1", "p1")).toBe(false);
    expect(store.isAccessOff("b1", "other")).toBe(false);
  });
});
