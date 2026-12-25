// Two checkout item offers on the same item: the later offer's row says which one goes first (job 7: overlapping item
// offers dropped silently).
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { CheckoutOffersScreen } from "@/apps/owner/screens/live-editor/checkout-offers/offers-screen";
import { normalizeProfileModel } from "@/apps/owner/screens/live-editor/profile-normalize";
import type { OrderDeal } from "@/workers/phase1-foundation/src/domain/order-deals";

const happy: OrderDeal = { id: "happy", kind: "buy_get", on: true, name: "Happy hour", productIds: ["latte"], buy: 0, get: 0, pct: 20 };
const latte: OrderDeal = { id: "latte", kind: "buy_get", on: true, name: "Latte week", productIds: ["latte"], buy: 0, get: 0, pct: 50 };

function render(locale: "en" | "ar", deals: OrderDeal[]) {
  const model = { ...normalizeProfileModel({}, locale === "ar" ? "rtl" : "ltr"), orderDeals: deals };
  return renderToStaticMarkup(
    <MemoryRouter>
      <CheckoutOffersScreen ctx={{ businessId: "b", pageId: "p", locale, presetId: null }} model={model} update={async () => true}
        onSaved={() => undefined} onBack={() => undefined} troubled={false} bar={() => null} />
    </MemoryRouter>,
  );
}

describe("checkout offers that share items", () => {
  it("warns on the later offer only, in English and Arabic", () => {
    const en = render("en", [happy, latte]);
    expect(en.match(/That one goes first/g)).toHaveLength(1);
    expect(en).toContain("is also in “Happy hour”. That one goes first, this one gets only what is left.");
    expect(en.indexOf("Latte week")).toBeLessThan(en.indexOf("That one goes first"));
    expect(render("ar", [happy, latte])).toContain("موجود أيضًا في «Happy hour»");
  });

  it("says nothing when the offers share no item or one is off", () => {
    expect(render("en", [happy, { ...latte, productIds: ["mocha"] }])).not.toContain("goes first");
    expect(render("en", [happy, { ...latte, on: false }])).not.toContain("goes first");
  });
});
