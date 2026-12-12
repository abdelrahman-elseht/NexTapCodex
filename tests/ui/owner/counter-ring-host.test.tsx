// Covers what counter mode shows: the tap bar for a waiting order, the full-screen ring with one big button, the order
// list after silencing, and the Arabic words. Excludes real sound and screen-awake, which need a phone.
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

const origin = "https://owner.nextap.example";

function memoryStorage(entries: [string, string][] = []) {
  const saved = new Map(entries);
  return {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => { saved.set(key, value); },
    removeItem: (key: string) => { saved.delete(key); },
  };
}

async function load(wanted: boolean, session = memoryStorage()) {
  vi.resetModules();
  const unlock = vi.fn<(quiet?: boolean) => Promise<boolean>>().mockResolvedValue(true);
  vi.doMock("@/apps/owner/counter-ring/ringer", () => ({ Ringer: class { unlock = unlock; start = vi.fn(async () => "ringing"); stop = vi.fn(); ringing = false; } }));
  vi.doMock("@/apps/owner/counter-ring/wake-lock", () => ({ ScreenAwake: class { keep = vi.fn(async () => undefined); release = vi.fn(); state = "off"; } }));
  vi.stubGlobal("localStorage", memoryStorage(wanted ? [["nextap.owner.counterRing", "1"]] : []));
  vi.stubGlobal("sessionStorage", session);
  const page = new EventTarget();
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", { dispatchEvent: () => true, location: { origin } });
  const store = await import("@/apps/owner/counter-ring/store");
  const { default: Host } = await import("@/apps/owner/counter-ring/counter-ring-host");
  const { CounterRingButton } = await import("@/apps/owner/counter-ring/ring-button");
  const { CounterRingCard } = await import("@/apps/owner/counter-ring/counter-ring-card");
  const button = () => renderToStaticMarkup(<CounterRingButton locale="en" />);
  const card = () => renderToStaticMarkup(<CounterRingCard locale="en" />);
  const render = (locale: "en" | "ar" = "en", at = "/owner/x") => renderToStaticMarkup(<MemoryRouter initialEntries={[at]}><Host locale={locale} /></MemoryRouter>);
  const order = (tag: string, title: string) => store.readOrderMessage({ type: "nextap-pager-order", tag, title, body: "2 × Latte", url: `${origin}/owner/x#order=a` }, origin)!;
  return { store, render, order, button, card, page, unlock };
}

describe("counter mode screen", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.doUnmock("@/apps/owner/counter-ring/ringer"); vi.doUnmock("@/apps/owner/counter-ring/wake-lock"); });

  it("shows nothing on a phone that never turned it on", async () => {
    expect((await load(false)).render()).toBe("");
  });

  it("shows no enable prompts when reopened with the ring enabled", async () => {
    const { store, render, button, card } = await load(true);
    expect(store.getCounterState()).toMatchObject({ wanted: true, armed: false });
    expect(render()).toBe("");
    expect(button()).toBe("");
    expect(card()).toContain("Counter mode is on.");
    expect(card()).not.toMatch(/Turn on ring|Turn ring on|Turn on counter mode|Tap anywhere to hear the ring/);
  });

  it("fills the screen with one big button while an order rings, then queues orders oldest first once silenced", async () => {
    const { store, render, order } = await load(true);
    await store.turnCounterRingOn();
    await store.receiveOrder(order("a", "Table 4 · Mona"), () => undefined);
    let markup = render();
    expect(markup).toContain('role="alertdialog"');
    expect(markup).toContain("Table 4 · Mona");
    expect(markup).toContain("2 × Latte");
    expect(markup).toContain("Got it");
    await store.receiveOrder(order("b", "Table 5"), () => undefined);
    markup = render();
    expect(markup).toContain("2 new orders");
    expect(markup).toContain("Show them one by one");
    expect(markup.indexOf("Table 4 · Mona")).toBeLessThan(markup.indexOf("Table 5"));
    store.silence();
    markup = render();
    expect(markup).not.toContain('role="alertdialog"');
    // the oldest order is shown big with one button; the count stays on top
    expect(markup).toContain("2 waiting");
    expect(markup).toContain("1 of 2");
    expect(markup).toContain('data-testid="counter-current"');
    expect(markup).toContain("Table 4 · Mona");
    expect(markup).not.toContain("Table 5");
    expect(markup.match(/>Open</g)).toHaveLength(1);
    expect(render("ar")).toContain("فتح");
    expect(render("ar")).toContain("2 في الانتظار");
    // while an order card is open, the queue steps aside to one "Next order" button on the side away from the + button
    markup = render("en", "/owner/x#order=abc");
    expect(markup).not.toContain('data-testid="counter-sheet"');
    expect(markup).toContain("Next order · 2 waiting");
    expect(markup).toContain("start-3");
    store.dismissOrders(["a", "b"]);
    // handled orders leave the queue but stay reachable for a while from a small "Earlier orders" button
    markup = render();
    expect(markup).not.toContain('data-testid="counter-sheet"');
    expect(markup).toContain("Earlier orders (2)");
    expect(markup).toContain("start-3");
    expect(markup).not.toContain("end-3");
  });

  it("shows one localized tap bar and lists the order that arrived before sound was armed", async () => {
    const { store, render } = await load(true);
    const hash = (order: object) => `#order=${Buffer.from(JSON.stringify(order)).toString("base64url")}`;
    const url = `${origin}/owner/businesses/b1/pages/p1/pager-devices${hash({ table: "", name: "", mode: "delivery", details: "12 Nile St, flat 4", instructions: "Gate code 55", note: "Extra napkins",
      items: [{ n: "Latte", q: 2, o: ["Milk: Oat", "Size: Large"] }, { n: "Croissant", q: 1 }], truncated: 0, receivedAt: Date.now(), id: "0d4b7c1e-2f3a-4b5c-8d6e-000000000009" })}`;
    let reply = "";
    await store.receiveOrder(store.readOrderMessage({ type: "nextap-pager-order", tag: "d1", title: "Delivery", body: "x", url }, origin)!, (answer) => { reply = answer; });
    expect(reply).toBe("off"); // the notification keeps its own sound until the ring is turned on
    const markup = render();
    expect(markup).not.toContain('role="alertdialog"');
    expect(markup).toContain('data-testid="counter-sheet"');
    expect(markup.match(/Tap anywhere to hear the ring/g)).toHaveLength(1);
    expect(markup).not.toContain("Turn ring on");
    expect(render("ar").match(/اضغط في أي مكان لسماع الجرس/g)).toHaveLength(1);
    // one item per line with its quantity, each option under it, and the address, instructions and note kept apart
    for (const part of ["2×", "Latte", "Milk", "Oat", "Large", "Croissant", "12 Nile St, flat 4", "Gate code 55", "Extra napkins", "Order history"]) expect(markup).toContain(part);
    expect(markup.indexOf("12 Nile St")).toBeLessThan(markup.indexOf("Gate code 55"));
  });

  for (const count of [10, 15]) {
    it(`rings once for ${count} orders that arrive together, numbers them oldest first and lets the cashier clear them one by one`, async () => {
      const { store, render, order } = await load(true);
      await store.turnCounterRingOn();
      const tags = Array.from({ length: count }, (_, i) => `t${i}`);
      for (const tag of tags) await store.receiveOrder(order(tag, `Guest ${tag}.`), () => undefined);
      await store.receiveOrder(order("t3", "Guest t3."), () => undefined); // the same order again (a repeated message)
      let markup = render();
      expect(markup).toContain(`${count} new orders`);
      expect((markup.match(/<li /g) ?? []).length).toBe(count);
      const positions = tags.map((tag) => markup.indexOf(`Guest ${tag}.`));
      expect(positions).toEqual([...positions].sort((a, b) => a - b)); // oldest first
      store.silence();
      for (const [index, tag] of tags.entries()) {
        markup = render();
        expect(markup).toContain(`${count - index} waiting`);
        expect(markup).toContain(`Guest ${tag}.`);
        expect(markup.match(/>Open</g)).toHaveLength(1);
        store.dismissOrders([tag]);
      }
      markup = render();
      expect(markup).toContain(`Earlier orders (${count})`);
    });
  }

  it("arms silently on a page tap and removes the tap bar", async () => {
    const { store, render, order, page, unlock } = await load(true);
    await store.receiveOrder(order("a", "Table 4"), () => undefined);
    expect(store.getCounterState().armed).toBe(false);
    expect(render()).toContain("Tap anywhere to hear the ring");
    page.dispatchEvent(new Event("click"));
    await vi.waitFor(() => expect(store.getCounterState().armed).toBe(true));
    expect(unlock).toHaveBeenCalledWith(true);
    expect(store.getCounterState().ringing).toBe(false);
    expect(render()).toContain("1 waiting");
    expect(render()).not.toContain("Tap anywhere to hear the ring");
  });

  it("shows Turn on ring when off and Ring on after enabling", async () => {
    const off = await load(false);
    expect(off.button()).toContain("Turn on ring");
    await off.store.turnCounterRingOn();
    expect(off.button()).toContain("Ring on");
    expect(off.button()).not.toContain("<button");
    expect((await load(true)).button()).toBe("");
  });

  it("restores the enabled preference from session storage when the local write fails", async () => {
    const session = memoryStorage();
    const { store } = await load(false, session);
    const write = vi.spyOn(localStorage, "setItem").mockImplementation(() => { throw new Error("Storage unavailable"); });
    await store.turnCounterRingOn();
    expect(write).toHaveBeenCalledWith("nextap.owner.counterRing", "1");
    expect(store.getCounterState().wanted).toBe(true);
    const reloaded = await load(false, session);
    expect(reloaded.store.getCounterState()).toMatchObject({ wanted: true, armed: false });
    expect(reloaded.button()).toBe("");
  });
});
