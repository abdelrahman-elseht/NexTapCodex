import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";

// Exercises the browser request encoder without a DOM or transport.
const script = new URL("../../workers/phase1-foundation/public/profile-assets/site/pager-request.js", import.meta.url);
const context = createContext({ crypto: { randomUUID: () => "2f1a9be1-3344-4aec-a944-5a6ce991b12a" } });
runInContext(readFileSync(script, "utf8"), context);
const pagerRequest = (context as unknown as {
  SitePagerRequest: { body(input: unknown): unknown; endpoint(siteData: unknown): string | null };
}).SitePagerRequest;

describe("public pager request builder", () => {
  it("targets only a public slug embedded in site data", () => {
    expect(pagerRequest.endpoint({ publicPageSlug: "branch-one" })).toBe("/api/pager/branch-one");
    expect(pagerRequest.endpoint({ publicPageSlug: "a/b" })).toBe("/api/pager/a%2Fb");
    expect(pagerRequest.endpoint({ publicPageSlug: null })).toBeNull();
    expect(pagerRequest.endpoint({})).toBeNull();
  });

  it("creates a schema-shaped body and trims names and options to their limits", () => {
    const long = "x".repeat(80);
    expect(pagerRequest.body({
      tableNumber: " 12 ",
      customerName: `  Ahmed\n  ${long} `,
      items: [{ name: ` ${long} `, quantity: 2, options: [` ${long} `] }],
    })).toEqual({
      idempotencyKey: "2f1a9be1-3344-4aec-a944-5a6ce991b12a",
      tableNumber: "12",
      customerName: `Ahmed ${"x".repeat(34)}`,
      note: "",
      items: [{ name: "x".repeat(60), quantity: 2, options: ["x".repeat(60)] }],
    });
  });

  it("sends the guest's special instructions as one line of at most 100 characters, and an empty one when there are none", () => {
    const withNote = pagerRequest.body({ tableNumber: "4", items: [], note: `  Less ice\n\nplease ${"x".repeat(200)}` }) as { note?: string };
    expect(withNote.note?.startsWith("Less ice please x")).toBe(true);
    expect(Array.from(withNote.note ?? "")).toHaveLength(100);
    expect(pagerRequest.body({ tableNumber: "4", items: [], note: "   " })).toMatchObject({ note: "" });
  });

  it("caps the item and option counts and preserves a caller key for retries", () => {
    const items = Array.from({ length: 45 }, (_, index) => ({ name: ` Item ${index} `, quantity: 1, options: Array(10).fill(" option ") }));
    const retryKey = "2f1a9be1-3344-4aec-a944-5a6ce991b12a";
    const result = pagerRequest.body({ idempotencyKey: retryKey, tableNumber: "4", items }) as {
      idempotencyKey: string; items: Array<{ name: string; options?: string[] }>;
    };
    expect(result.idempotencyKey).toBe(retryKey);
    expect(result.items).toHaveLength(40);
    expect(result.items[0]?.name).toBe("Item 0");
    expect(result.items[0]?.options).toHaveLength(8);
  });
});
