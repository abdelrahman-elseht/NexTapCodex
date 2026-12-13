import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { verifyPin } from "../../workers/phase1-foundation/src/domain/loyalty-keys";

// The demo staff PINs written next to the seed must open the hashes stored there (tests/fixtures/public-demo/owner-link.sql).
describe("demo staff seed", () => {
  it("stores hashes that the demo PINs open", async () => {
    const seed = readFileSync("tests/fixtures/public-demo/owner-link.sql", "utf8");
    const pins: Record<string, string> = { "staff-demo-manager": "1111", "staff-demo-cashier": "2222", "staff-demo-waiter-a": "3333", "staff-demo-waiter-b": "4444" };
    for (const [id, pin] of Object.entries(pins)) {
      const row = new RegExp(`\\('${id}','biz-test-001','[^']+','(?:cashier|manager)','([0-9a-f]{32})','([0-9a-f]{64})'`).exec(seed);
      expect(row, id).toBeTruthy();
      expect(await verifyPin(pin, row![1]!, row![2]!), id).toBe(true);
    }
  });
});
