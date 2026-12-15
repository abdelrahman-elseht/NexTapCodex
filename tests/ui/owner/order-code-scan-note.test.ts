// The cashier's scanned-order card shows why a send failed (job 7: "Send to the kitchen" answered 503 and the screen showed
// nothing, because the message was drawn only on the screen behind the card). Source check: the owner UI suites have no DOM.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("apps/owner/screens/counter/order-code-scan.tsx", "utf8");

describe("scanned order send failure", () => {
  it("draws the note on the order card, above Send to the kitchen", () => {
    const card = source.slice(source.indexOf("if (order) {"), source.indexOf("Send to the kitchen"));
    expect(card).toContain('{note && <p role="alert"');
  });
  it("falls back to a plain sentence for any other refusal, a 503 included", () => {
    expect(source).toContain('tr("The order was not sent. Try again."');
  });
});
