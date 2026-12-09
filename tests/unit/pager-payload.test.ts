// Owns focused pager payload size and truncation coverage; excludes route and delivery behavior.
import { describe, expect, it } from "vitest";
import { formatPagerPayload } from "../../workers/phase1-foundation/src/domain/pager-push";

describe("pager push payload", () => {
  it.each([1, 5, 40])("formats %i items within the encrypted body allowance", (count) => {
    const payload = formatPagerPayload({ tableNumber: "12", items: Array.from({ length: count }, (_, i) => ({ name: `Item ${i}`, quantity: 1 })) });
    expect(payload.byteLength + 86 + 1 + 16).toBeLessThanOrEqual(4096);
  });
  it("truncates whole lines and counts omitted items", () => {
    const payload = formatPagerPayload({ tableNumber: "12", items: Array.from({ length: 40 }, (_, i) => ({ name: `طبق ${i} ${"ممتاز ".repeat(8)}`, quantity: 1 })) });
    const value = JSON.parse(new TextDecoder().decode(payload)) as { items: Array<{ n: string }>; truncated?: number };
    expect(value.truncated).toBeGreaterThan(0);
    expect(value.items.at(-1)?.n).toContain(`+${value.truncated} more items`);
    expect(payload.byteLength + 103).toBeLessThanOrEqual(4096);
  });
});
