// Covers what counter mode shows: the paused bar after reopening, the full-screen ring with one big button, the order
// list after silencing, and the Arabic words. Excludes real sound and screen-awake, which need a phone.
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

const origin = "https://owner.nextap.example";

async function load(wanted: boolean) {
  vi.resetModules();
  vi.doMock("@/apps/owner/counter-ring/ringer", () => ({ Ringer: class { unlock = vi.fn(async () => true); start = vi.fn(async () => "ringing"); stop = vi.fn(); ringing = false; } }));
  vi.doMock("@/apps/owner/counter-ring/wake-lock", () => ({ ScreenAwake: class { keep = vi.fn(async () => undefined); release = vi.fn(); state = "off"; } }));
  const saved = new Map<string, string>(wanted ? [["nextap.owner.counterRing", "1"]] : []);
  vi.stubGlobal("localStorage", { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => saved.set(k, v), removeItem: (k: string) => saved.delete(k) });
  vi.stubGlobal("window", { dispatchEvent: () => true, location: { origin } });
  const store = await import("@/apps/owner/counter-ring/store");
  const { default: Host } = await import("@/apps/owner/counter-ring/counter-ring-host");
  const { CounterRingButton } = await import("@/apps/owner/counter-ring/ring-button");
  const button = () => renderToStaticMarkup(<CounterRingButton locale="en" />);
  const render = (locale: "en" | "ar" = "en") => renderToStaticMarkup(<MemoryRouter><Host locale={locale} /></MemoryRouter>);
  const order = (tag: string, title: string) => store.readOrderMessage({ type: "nextap-pager-order", tag, title, body: "2 × Latte", url: `${origin}/owner/x#order=a` }, origin)!;
  return { store, render, order, button };
}

describe("counter mode screen", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.doUnmock("@/apps/owner/counter-ring/ringer"); vi.doUnmock("@/apps/owner/counter-ring/wake-lock"); });

  it("shows nothing on a phone that never turned it on", async () => {
    expect((await load(false)).render()).toBe("");
  });

  it("asks for one tap after the app reopens, because sound needs a tap", async () => {
    const markup = (await load(true)).render();
    expect(markup).toContain("Counter mode is paused. Tap to turn the ring on.");
    expect(markup).toContain("Turn ring on");
  });

  it("fills the screen with one big button while an order rings, then lists orders once silenced", async () => {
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
    expect(markup).toContain("Stop ringing");
    store.silence();
    markup = render();
    expect(markup).not.toContain('role="alertdialog"');
    expect(markup.match(/>Open</g)).toHaveLength(2);
    expect(render("ar")).toContain("فتح");
    store.dismissOrders(["a", "b"]);
    expect(render()).toBe("");
  });

  it("lets a cashier phone turn the ring on but not off", async () => {
    const off = await load(false);
    expect(off.button()).toContain("Turn on ring");
    await off.store.turnCounterRingOn();
    expect(off.button()).toContain("Ring on");
    expect(off.button()).not.toContain("<button");
    expect((await load(true)).button()).toBe("");
  });
});
