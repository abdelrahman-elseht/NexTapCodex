// The owner's WhatsApp messages editor: the parts it offers, how a blank part falls back to the page default, and its
// example order message, which must read exactly as the customer page's own message (cart-order.js).
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { VISITOR_MESSAGE_KEYS, validateProfileVisitorSettings } from "../../workers/phase1-foundation/src/domain/profile-visitor-settings";
import { SITE_MESSAGE_DEFAULTS } from "../../workers/phase1-foundation/src/profile-ui/site/site-messages";
import { BOOK_NOW_PART, EXAMPLE_ORDER, ORDER_PARTS, exampleBookNow, exampleOrder, withPart, wordsFor } from "../../apps/owner/screens/live-editor/editors/visitor-messages";

const siteDir = new URL("../../workers/phase1-foundation/public/profile-assets/site/", import.meta.url);

function loadCartOrder() {
  const context = createContext({ URL });
  runInContext(readFileSync(new URL("../profile-cart-routing.js", siteDir), "utf8"), context);
  runInContext(readFileSync(new URL("cart-order.js", siteDir), "utf8"), context);
  return (context as unknown as { SiteCartOrder: { orderMessage(input: Record<string, unknown>): string } }).SiteCartOrder;
}

describe("owner WhatsApp messages editor", () => {
  it("offers every part the page lets the owner reword, once each", () => {
    const keys = [BOOK_NOW_PART, ...ORDER_PARTS].map((part) => part.key);
    expect([...keys].sort()).toEqual([...VISITOR_MESSAGE_KEYS].sort());
    expect(new Set(keys).size).toBe(keys.length);
    for (const part of [BOOK_NOW_PART, ...ORDER_PARTS]) expect(part.en && part.ar).toBeTruthy();
  });

  it("leaves a blank part out, so the page uses its default, and keeps what the owner typed", () => {
    let messages = withPart(undefined, "total", "Grand total");
    messages = withPart(messages, "hello", "   ");
    expect(messages).toEqual({ total: "Grand total" });
    expect(withPart(messages, "total", "")).toEqual({});
    expect(() => validateProfileVisitorSettings({ visitorMessages: messages })).not.toThrow();
    const words = wordsFor("ar", messages);
    expect(words.total).toBe("Grand total");
    expect(words.hello).toBe(SITE_MESSAGE_DEFAULTS.ar.hello);
  });

  it("builds the Book now example as the page does", () => {
    const words = wordsFor("en", { bookNow: "Hello {business}! {service} please, {service}." });
    expect(exampleBookNow(words, "Northside", "Latte")).toBe("Hello Northside! Latte please, Latte.");
  });

  it("shows the order example exactly as the customer page writes the message, in both languages and with the owner's words", () => {
    const helpers = loadCartOrder();
    for (const language of ["en", "ar"] as const) {
      for (const own of [undefined, { hello: "Hi there", orderNo: "Ref", confirms: "We call to confirm.", deliveryFees: "Driver", total: "Pay" }]) {
        const words = wordsFor(language, own);
        const sample = EXAMPLE_ORDER[language];
        const page = helpers.orderMessage({
          language, modeId: "delivery", details: sample.address, orderNo: "1024", currency: sample.currency, words,
          items: [{ name: sample.item, qty: 2, options: [], priceMinor: 6_000 }],
          rows: { deliveryFee: { minor: 2_000 } }, totalMinor: 14_000,
        });
        expect(exampleOrder(language, words)).toBe(page);
      }
    }
  });

  it("opens from the cart's confirm button in the preview, not from the empty cart's browse button", () => {
    const bridge = readFileSync(new URL("../editor/editor-bridge.js", siteDir), "utf8");
    expect(bridge).toContain('"#cart-summary .cart-confirm:not(.cart-browse):not([data-edit-section])"');
    expect(bridge).toContain('button.dataset.editSection = "visitor-messages"');
  });
});
