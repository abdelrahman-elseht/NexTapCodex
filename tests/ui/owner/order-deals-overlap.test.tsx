// Two checkout item offers on the same item: the later offer's card says which one the cart applies first (job 7:
// overlapping item offers dropped silently).
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OrderDealsEditor } from "@/apps/owner/screens/live-editor/editors/order-deals-editor";
import { normalizeProfileModel } from "@/apps/owner/screens/live-editor/profile-normalize";
import type { OrderDeal } from "@/workers/phase1-foundation/src/domain/order-deals";

const happy: OrderDeal = { id: "happy", kind: "buy_get", on: true, name: "Happy hour", productIds: ["latte"], buy: 0, get: 0, pct: 20 };
const latte: OrderDeal = { id: "latte", kind: "buy_get", on: true, name: "Latte week", productIds: ["latte"], buy: 0, get: 0, pct: 50 };

function render(locale: "en" | "ar", deals: OrderDeal[]) {
  const model = { ...normalizeProfileModel({}, locale === "ar" ? "rtl" : "ltr"), orderDeals: deals };
  return renderToStaticMarkup(<OrderDealsEditor ctx={{ businessId: "b", pageId: "p", locale }} model={model} index={0} onChange={() => undefined} />);
}

describe("checkout offers that share items", () => {
  it("warns on the later offer only, in English and Arabic", () => {
    const en = render("en", [happy, latte]);
    expect(en.match(/which the cart applies first/g)).toHaveLength(1);
    expect(en).toContain("also in “Happy hour”, which the cart applies first. When both are on together, this offer only gets what that one leaves.");
    expect(en.indexOf("Latte week")).toBeLessThan(en.indexOf("which the cart applies first"));
    const ar = render("ar", [happy, latte]);
    expect(ar).toContain("ضمن عرض «Happy hour» أيضًا، والسلة تطبّقه أولًا.");
  });

  it("says nothing when the offers share no item or one is off", () => {
    expect(render("en", [happy, { ...latte, productIds: ["mocha"] }])).not.toContain("applies first");
    expect(render("en", [happy, { ...latte, on: false }])).not.toContain("applies first");
  });
});
