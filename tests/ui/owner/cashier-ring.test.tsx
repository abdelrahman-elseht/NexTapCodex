// The red screen on a cashier phone as it first draws (apps/owner/counter-ring/cashier-ring.tsx): one order open and the
// others a line each, the three lines and "+N more", what the main button says, and Arabic. No DOM here: the presses, the
// rest, the sound and the scrolling are in tests/e2e/journey-j6b-cashier-orders.spec.ts.
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

const origin = "https://owner.nextap.example";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function memoryStorage(entries: [string, string][] = []) {
  const saved = new Map(entries);
  return { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => { saved.set(key, value); }, removeItem: (key: string) => { saved.delete(key); } };
}

async function load(signedIn = true, loyalty = true) {
  vi.resetModules();
  vi.doMock("@/apps/owner/counter-ring/ringer", () => ({ Ringer: class { unlock = vi.fn(async () => true); start = vi.fn(async () => "ringing"); stop = vi.fn(); off = vi.fn(); prepare = vi.fn(); shown = vi.fn(); ringing = false; } }));
  vi.doMock("@/apps/owner/counter-ring/wake-lock", () => ({ ScreenAwake: class { keep = vi.fn(async () => undefined); release = vi.fn(); state = "off"; } }));
  vi.stubGlobal("localStorage", memoryStorage([["nextap.owner.counterRing", "1"], ["nextap-counter-mode", "1"]]));
  vi.stubGlobal("sessionStorage", memoryStorage());
  vi.stubGlobal("document", new EventTarget());
  vi.stubGlobal("window", { dispatchEvent: () => true, location: { origin } });
  const store = await import("@/apps/owner/counter-ring/store");
  const { record, sessionState, setStaff } = await import("@/apps/owner/screens/counter/orders/session");
  const { default: Ring } = await import("@/apps/owner/counter-ring/cashier-ring");
  if (signedIn) setStaff({ loyalty });
  await store.turnCounterRingOn();
  let at = 0;
  const ring = async (more: Record<string, unknown> = {}) => {
    const n = ++at;
    const value = { id: id(n), table: String(n), name: `Guest ${n}`, items: [{ n: `Item ${n}`, q: 1, o: ["Size: Large"] }], note: "", receivedAt: Date.now(), ...more };
    const url = `${origin}/owner/businesses/b/pages/p/pager-devices#order=${Buffer.from(JSON.stringify(value)).toString("base64url")}`;
    await store.receiveOrder(store.readOrderMessage({ type: "nextap-pager-order", tag: `pager-${n}-${value.id}`, title: "", body: "", url }, origin, Date.now() + n)!, () => undefined);
  };
  const render = (locale: "en" | "ar" = "en") => renderToStaticMarkup(<MemoryRouter initialEntries={["/owner/"]}><Ring locale={locale} /></MemoryRouter>);
  return { ring, render, record, sessionState };
}
const count = (html: string, part: string) => html.split(part).length - 1;
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("the cashier's red screen", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.doUnmock("@/apps/owner/counter-ring/ringer"); vi.doUnmock("@/apps/owner/counter-ring/wake-lock"); });

  it("opens the only order, with its note first, its choices as worded, and a Confirm that starts at rest", async () => {
    const { ring, render } = await load();
    await ring({ note: "No sugar", prices: { subtotal: 22500, service: 0, tax: 0, delivery: 0, total: 22500, currency: "EGP" } });
    const html = render();
    expect(text(html)).toContain("New order");
    expect(text(html)).toContain("Table 1 Guest 1");
    expect(html.indexOf("No sugar")).toBeLessThan(html.indexOf("Item 1"));
    expect(html).toContain("Size: Large");
    expect(html).toMatch(/data-testid="ring-confirm" disabled=""/);
    expect(text(html)).toMatch(/Confirm Table 1 EGP\s225\.00 Later/);
    expect(html).not.toContain('data-testid="ring-lines"');
    expect(html).not.toContain("opacity-75"); // nothing faded on this screen
  });

  it("shows each priced item's amount beside it, and none on an order without prices", async () => {
    const priced = await load();
    // 2 lattes at 90 with an add-on, one line amount; the offer and fees are only in the button's total
    await priced.ring({ items: [{ n: "Latte", q: 2, o: ["Milk: Oat"], p: 18000 }, { n: "Croissant", q: 1, p: 4500 }, { n: "Cake", q: 1, x: "sold_out" }],
      prices: { subtotal: 22500, service: 0, tax: 0, delivery: 0, total: 22500, currency: "EGP" } });
    for (const [locale, latte] of [["en", /EGP\s180\.00/], ["ar", /١٨٠٫٠٠/]] as const) {
      const html = priced.render(locale);
      expect(count(html, 'data-testid="ring-price"')).toBe(2);
      expect(text(html)).toMatch(latte);
    }
    const bare = await load();
    await bare.ring({ items: [{ n: "Latte", q: 2 }] });
    expect(bare.render()).not.toContain('data-testid="ring-price"');
  });

  it("writes the offers with what each takes off, above the items, and marks an item at an offer price", async () => {
    const { ring, render } = await load();
    await ring({ items: [{ n: "Latte", q: 2, p: 18000, d: 1 }, { n: "Croissant", q: 1, p: 4500 }], offers: ["Ten percent", "Free delivery"], offerMinors: [2250, 2500],
      prices: { subtotal: 22500, service: 0, tax: 0, delivery: 2500, total: 20250, currency: "EGP" } });
    const html = render();
    expect(text(html)).toMatch(/Offers Ten percent −EGP\s22\.50 Free delivery −EGP\s25\.00/);
    expect(html.indexOf("Ten percent")).toBeLessThan(html.indexOf("Latte"));
    expect(count(html, 'data-testid="ring-on-offer"')).toBe(1);
    expect(text(html)).toContain("Latte Offer price");
    expect(text(render("ar"))).toContain("سعر العرض");
  });

  it("says how the customer's card stands: free items taken, stamps and a ready one; a new card in words", async () => {
    const known = await load();
    await known.ring({ card: { stamps: 3, needed: 8, ready: 1, taken: 2 } });
    expect(text(known.render())).toContain("Free items taken: 2 · Stamps 3 of 8 1 free item ready");
    expect(text(known.render("ar"))).toContain("هدايا أخذها: 2 · الأختام 3 من 8");
    const fresh = await load();
    await fresh.ring({ card: { stamps: 0, needed: 8, ready: 0, taken: 0 } });
    expect(text(fresh.render())).toContain("New to stamps");
    const none = await load();
    await none.ring();
    expect(none.render()).not.toContain('data-testid="order-card-line"');
  });

  it("lists the others oldest first, three lines and then how many more", async () => {
    const { ring, render } = await load();
    for (let n = 0; n < 7; n += 1) await ring();
    const html = render();
    expect(text(html)).toContain("7 new orders");
    expect(count(html, 'data-testid="ring-line"')).toBe(3);
    expect(text(html)).toContain("+3 more orders");
    expect(text(html)).toContain("Table 2 Guest 2 1 item");
    expect(html.indexOf("Guest 2")).toBeLessThan(html.indexOf("Guest 3"));
    expect(html).not.toContain("Item 2"); // only the open order's items
  });

  it("only opens an order that needs a person first, or when no cashier is signed in", async () => {
    const flagged = await load();
    await flagged.ring({ repeat: true });
    await flagged.ring();
    let html = flagged.render();
    expect(html).toContain('data-testid="ring-open"');
    expect(html).not.toContain('data-testid="ring-confirm"');
    expect(html).toContain("Possible repeat");
    expect(count(html, 'data-testid="ring-line"')).toBe(1);
    const nobody = await load(false);
    await nobody.ring();
    html = nobody.render();
    expect(html).toContain('data-testid="ring-open"');
    expect(html).not.toContain('data-testid="ring-confirm"');
  });

  it("confirms a group order here, and says how many friends it stamps, with a way to stamp fewer", async () => {
    const group = { stamp: true, phone: "01012345678", groupStamps: 2 };
    const { ring, render, record, sessionState } = await load();
    await ring(group);
    let html = render();
    expect(html).toContain('data-testid="ring-confirm"');
    expect(html).not.toContain('data-testid="ring-open"');
    expect(text(html)).toMatch(/Also adds 1 stamp to 010•••678 and 2 friends Change/);
    expect(text(render("ar"))).toMatch(/يضيف أيضًا ختمًا إلى 010•••678 وإلى صاحبين تغيير/);
    // lowered in New: the red screen says and sends that number
    const order = { ...group, id: id(1), table: "1", name: "Guest 1", items: [], note: "", receivedAt: 1, truncated: 0 };
    record(id(1), order, {});
    expect(sessionState().records.get(id(1))!.group).toBe(2);
    record(id(1), order, { group: 1 });
    expect(text(render())).toContain("010•••678 and 1 friend Change");
    record(id(1), order, { group: 0 });
    expect(text(render())).toMatch(/010•••678 Change/);
    // an order with no friends reads as before
    const alone = await load();
    await alone.ring({ stamp: true, phone: "01012345678" });
    html = alone.render();
    expect(text(html)).toContain("Also adds 1 stamp to 010•••678");
    expect(html).not.toContain('data-testid="ring-friends"');
    // no number for the guest who ordered, or no stamps on this plan: a person opens it
    const open = await load();
    await open.ring({ stampByPhone: true, groupStamps: 2 });
    expect(open.render()).toContain('data-testid="ring-open"');
    const tier3 = await load(true, false);
    await tier3.ring(group);
    expect(tier3.render()).toContain('data-testid="ring-open"');
  });

  it("says Confirm delivery or pickup, and is in Arabic", async () => {
    const { ring, render } = await load();
    await ring({ mode: "delivery", name: "Omar", details: "12 Example Street" });
    await ring({ mode: "pickup", name: "Salma" });
    expect(text(render())).toContain("Confirm delivery");
    expect(render()).toContain("12 Example Street");
    const arabic = text(render("ar"));
    expect(arabic).toContain("طلبان جديدان");
    expect(arabic).toContain("تأكيد طلب التوصيل");
    expect(arabic).toContain("لاحقًا");
  });
});
