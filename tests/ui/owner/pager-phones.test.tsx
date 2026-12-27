// The connected phones screen's words (docs/specs/ui-refactor/PHONES_SCREEN.md): tables as people say them, which phone
// rings on each plan, and the stop-orders line. The screen itself: tier-test-fixes.test.tsx and table-count-tier.test.tsx.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { shortState } from "@/apps/owner/order-stops/texts";
import type { PagerDevice } from "@/apps/owner/pager-devices";
import { RingNote, sayTables, tablesText } from "@/apps/owner/screens/pager-sections";

const phone = (id: string, tables: string | null, more: Partial<PagerDevice> = {}): PagerDevice =>
  ({ id, createdAt: "2026-12-15T00:00:00Z", label: id, tables, thisDevice: false, ...more });
const note = (devices: PagerDevice[], oneOnly = false) => renderToStaticMarkup(<RingNote locale="en" devices={devices} tableCount={8} oneOnly={oneOnly} />);

describe("tables as people say them", () => {
  it("joins ranges and single numbers in both languages", () => {
    expect(sayTables([1, 2, 3, 4], "en")).toBe("1 to 4");
    expect(sayTables([2, 5, 6, 7, 8], "en")).toBe("2 and 5 to 8");
    expect(sayTables([1, 2], "en")).toBe("1 and 2");
    expect(sayTables([1, 3, 5], "en")).toBe("1, 3 and 5");
    expect(sayTables([2, 5, 6, 7], "ar")).toBe("2 و5 إلى 7");
    expect(tablesText("3", true, "en")).toBe("Table 3");
    expect(tablesText("1-4", false, "en")).toBe("All tables");
    expect(tablesText(null, true, "ar")).toBe("كل الطاولات");
  });
});

describe("which phone rings", () => {
  it("names the one phone below tier 4", () => {
    expect(note([phone("Front", null, { quiet: true }), phone("Cashier", "1-4")], true)).toContain("Only one phone rings on your plan: Cashier.");
    expect(note([phone("Front", null)], true)).toContain("Front rings for every order.");
  });

  it("says every phone rings until one has its own tables, then what the sections leave out or share", () => {
    expect(note([phone("Front", null), phone("Mona", null)])).toContain("Every connected phone rings for every order.");
    const split = note([phone("Ahmed", "1-3"), phone("Mona", "3-5")]);
    expect(split).toContain("Each phone rings only for its tables.");
    expect(split).toContain("Delivery and pickup orders ring every phone.");
    expect(split).toContain("No waiter has tables 6 to 8, so they ring every phone.");
    expect(split).toContain("Table 3 rings more than one phone.");
    expect(note([])).toBe("");
  });
});

describe("the stop orders line", () => {
  const stop = { until: null } as never;
  const view = (...stopped: boolean[]) => ({ kind: "lines" as const, canStop: true,
    lines: (["dine_in", "delivery", "pickup"] as const).slice(0, stopped.length).map((type, i) => ({ type, stop: stopped[i] ? stop : null })) });
  it("names what is stopped, so it is seen without opening", () => {
    expect(shortState(view(false, false), "en", false)).toBe("All open");
    expect(shortState(view(false, true), "en", false)).toBe("Delivery stopped");
    expect(shortState(view(true, true), "en", false)).toBe("All stopped");
    expect(shortState({ kind: "publish_first" }, "en", false)).toBe("Publish first");
  });
});
