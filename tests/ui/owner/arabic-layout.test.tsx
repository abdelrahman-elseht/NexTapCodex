// Covers the owner app's Arabic layout fixes from the phone test: the language switch in the top bar (not in the page's
// content), and order lines that each take their own text direction, so an English item reads from the left on an
// Arabic screen. Excludes the browser's own bidi drawing, which needs a real phone.
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { AppShell } from "@/apps/shared/app-shell";
import { OrderLines } from "@/apps/owner/screens/order-lines";

describe("Arabic layout", () => {
  it("puts the controls passed as headerEnd in the top bar, before the page content", () => {
    const html = renderToStaticMarkup(<MemoryRouter><AppShell applicationName="NexTap Owner" navigation={[]} identity={null}
      headerEnd={<button type="button">English</button>}><p>Page content</p></AppShell></MemoryRouter>);
    const header = html.slice(html.indexOf("<header"), html.indexOf("</header>"));
    expect(header).toContain(">English</button>");
    expect(html.indexOf(">English</button>")).toBeLessThan(html.indexOf("Page content"));
  });

  it("gives each item and option line its own direction, quantity first", () => {
    const html = renderToStaticMarkup(<div dir="rtl"><OrderLines locale="ar" order={{ table: "4", name: "", note: "", truncated: 0, receivedAt: 1,
      items: [{ n: "A better morning", q: 2, o: ["Size: Large", "Milk: Oat"] }, { n: "قهوة تركي", q: 1 }] }} /></div>);
    expect(html.match(/<li dir="auto" class="min-w-0 break-words text-start">/g)).toHaveLength(2);
    expect(html.match(/<li dir="auto" class="text-start">/g)).toHaveLength(2);
    expect(html).toMatch(/<span class="tabular-nums" dir="ltr">2×<\/span> A better morning/);
  });

  it("shows a priced order's names with line prices, the lines left out of the total and the totals, in either language", () => {
    const order = { table: "4", name: "", note: "", truncated: 0, receivedAt: 1, offers: ["Discount 10%"], offerMinors: [600],
      items: [{ n: "Mint tea", q: 2, p: 6000 }, { n: "Cake", q: 1, x: "sold_out" as const }],
      prices: { subtotal: 6000, service: 648, tax: 830, delivery: 0, total: 6878, currency: "EGP" } };
    const english = renderToStaticMarkup(<OrderLines locale="en" order={order} />);
    expect(english).toContain("Mint tea");
    expect(english).toContain("EGP\u00a060.00");
    expect(english).toContain("Cake");
    expect(english).toContain("Sold out, not in the total");
    expect(english.replace(/<[^>]+>/g, "")).toContain("Discount 10% −EGP\u00a06.00");
    expect(english).toMatch(/Total<\/dt><dd[^>]*>EGP\u00a068.78</);
    expect(english).not.toContain("Delivery fee");
    const arabic = renderToStaticMarkup(<OrderLines locale="ar" order={order} />);
    expect(arabic).toContain("Mint tea");
    expect(arabic).toContain("الإجمالي");
    expect(arabic).toContain("نفد، ليس في الإجمالي");
    // an order from an older guest page has no prices: names only, as before
    const plain = renderToStaticMarkup(<OrderLines locale="en" order={{ ...order, prices: undefined as never, offerMinors: undefined as never }} />);
    expect(plain).not.toContain("Total");
    expect(plain).not.toContain("60.00");
  });
});
