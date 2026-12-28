// Covers what counter mode shows: the tap bar for a waiting order, the full-screen ring with one big button, the order
// list after silencing, and the Arabic words. Excludes real sound and screen-awake, which need a phone.
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OrderPage } from "@/apps/owner/screens/order-page";

const origin = "https://owner.nextap.example";
const hash = (order: object) => `#order=${Buffer.from(JSON.stringify(order)).toString("base64url")}`;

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
  vi.doMock("@/apps/owner/counter-ring/ringer", () => ({ Ringer: class { unlock = unlock; start = vi.fn(async () => "ringing"); stop = vi.fn(); off = vi.fn(); prepare = vi.fn(); shown = vi.fn(); ringing = false; } }));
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

  it("covers the screen with one tap to turn the ring on when reopened with the ring enabled (owner, Dec 14)", async () => {
    const { store, render, button, card } = await load(true);
    expect(store.getCounterState()).toMatchObject({ wanted: true, armed: false });
    const markup = render();
    expect(markup).toContain('data-testid="counter-tap-gate"');
    expect(markup.match(/Tap anywhere to turn the ring on/g)).toHaveLength(1);
    expect(markup).toContain(">Turn on ring</span>"); // drawn as a button, so the yellow page reads as one tap
    expect(markup).not.toContain("waiting");
    expect(render("ar")).toContain("اضغط في أي مكان لتشغيل الرنين");
    expect(button()).toBe("");
    expect(card()).toContain("Counter mode is on for this phone.");
    expect(card()).not.toMatch(/Turn on ring|Turn ring on|Turn on counter mode|Tap anywhere/);
  });

  it("fills the screen with one big button while an order rings, then queues orders oldest first once silenced", async () => {
    const { store, render, order } = await load(true);
    await store.turnCounterRingOn();
    await store.receiveOrder(order("a", "Table 4 · Mona"), () => undefined);
    let markup = render();
    expect(markup).toContain('role="alertdialog"');
    expect(markup).toContain("Table 4 · Mona");
    expect(markup).toContain("2 × Latte");
    expect(markup).toContain(">Open order</button>"); // the button says where the tap leads (O-12)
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
    // the page gets room at its end, so the button never covers the card's last lines or its buttons
    expect(markup).toContain("body{padding-bottom:calc(5rem + env(safe-area-inset-bottom))}");
    store.dismissOrders(["a", "b"]);
    // handled orders leave the queue but stay reachable, until confirmed or ignored, from a small "Not confirmed" button
    markup = render();
    expect(markup).not.toContain('data-testid="counter-sheet"');
    expect(markup).toContain("Not confirmed (2)");
    expect(markup).toContain("start-3");
    expect(markup).not.toContain("end-3");
  });

  it("keeps the tap screen over an order that arrived before sound was armed, with the count, then lists it once tapped", async () => {
    const { store, render } = await load(true);
    const url = `${origin}/owner/businesses/b1/pages/p1/pager-devices${hash({ table: "", name: "", mode: "delivery", details: "12 Nile St, flat 4", instructions: "Gate code 55", note: "Extra napkins",
      items: [{ n: "Latte", q: 2, o: ["Milk: Oat", "Size: Large"] }, { n: "Croissant", q: 1 }], truncated: 0, receivedAt: Date.now(), id: "0d4b7c1e-2f3a-4b5c-8d6e-000000000009" })}`;
    let reply = "";
    await store.receiveOrder(store.readOrderMessage({ type: "nextap-pager-order", tag: "d1", title: "Delivery", body: "x", url }, origin)!, (answer) => { reply = answer; });
    expect(reply).toBe("off"); // the notification keeps its own sound until the ring is turned on
    const gate = render();
    expect(gate).not.toContain('role="alertdialog"');
    expect(gate).toContain('data-testid="counter-tap-gate"');
    expect(gate).toContain("1 waiting");
    expect(gate).not.toContain('data-testid="counter-sheet"');
    expect(await store.armFromTap()).toBe(true);
    store.silence();
    const markup = render();
    expect(markup).toContain('data-testid="counter-sheet"');
    expect(markup).not.toContain("Tap anywhere");
    // one item per line with its quantity, each option under it, and the address, instructions and note kept apart
    for (const part of ["2×", "Latte", "Milk", "Oat", "Large", "Croissant", "12 Nile St, flat 4", "Gate code 55", "Extra napkins", "Order history"]) expect(markup).toContain(part);
    expect(markup.indexOf("12 Nile St")).toBeLessThan(markup.indexOf("Gate code 55"));
  });

  it.each([
    ["en", "Possible repeat"],
    ["ar", "قد يكون مكررًا"],
  ] as const)("tags only the repeat order in the list and current order in %s", async (locale, tagText) => {
    const { store, render } = await load(true);
    await store.turnCounterRingOn();
    for (const [tag, details] of [
      ["repeat", { table: "4", name: "Mona", items: [], repeat: true }],
      ["regular", { table: "5", name: "Ali", items: [] }],
    ] as const) {
      const url = `${origin}/owner/x${hash(details)}`;
      await store.receiveOrder(store.readOrderMessage({ type: "nextap-pager-order", tag, url }, origin)!, () => undefined);
    }
    const list = render(locale);
    expect(list).toContain('role="alertdialog"');
    const rows = list.match(/<li\b[^>]*>.*?<\/li>/g) ?? [];
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain("Mona");
    expect(rows[0]).toContain(tagText);
    expect(rows[1]).toContain("Ali");
    expect(rows[1]).not.toContain(tagText);

    store.silence();
    const current = render(locale);
    expect(current).toContain('data-testid="counter-current"');
    expect(current).toContain("Mona");
    expect(current).toContain(tagText);

    store.dismissOrders(["repeat"]);
    const regular = render(locale);
    expect(regular).toContain('data-testid="counter-current"');
    expect(regular).toContain("Ali");
    expect(regular).not.toContain(tagText);
  });

  it.each([
    ["en", "Possible repeat: the same items came from this table in the last 10 minutes. Check before making it.",
      "Possible repeat: the same items came from this number in the last 10 minutes. Check before making it."],
    ["ar", "قد يكون طلبًا مكررًا: نفس الأصناف وصلت من هذه الطاولة خلال آخر 10 دقائق. تأكد قبل التحضير.",
      "قد يكون طلبًا مكررًا: نفس الأصناف وصلت من نفس الرقم خلال آخر 10 دقائق. تأكد قبل التحضير."],
  ] as const)("shows the matching repeat note alongside the spam note on the order card in %s", (locale, tableNote, phoneNote) => {
    const renderCard = (details: object) => renderToStaticMarkup(
      <MemoryRouter initialEntries={[`/owner/x${hash({ table: "4", items: [], flagged: true, ...details })}`]}>
        <OrderPage locale={locale} />
      </MemoryRouter>,
    );
    const table = renderCard({ repeat: true });
    expect(table).toContain(tableNote);
    expect(table.match(/role="note"/g)).toHaveLength(2);
    for (const mode of ["delivery", "pickup"]) {
      expect(renderCard({ mode, repeat: true })).toContain(phoneNote);
    }
    const regular = renderCard({});
    expect(regular.match(/role="note"/g)).toHaveLength(1);
    expect(regular).not.toContain(tableNote);
  });

  it("says the only thing a test ring's button does: stop ringing", async () => {
    const { store, render } = await load(true);
    await store.turnCounterRingOn();
    await store.receiveOrder(store.readOrderMessage({ type: "nextap-pager-order", tag: "test", title: "Test ring", body: "Test", url: null, test: true }, origin)!, () => undefined);
    expect(render()).toContain(">Stop ringing</button>");
    expect(render("ar")).toContain(">إيقاف الرنين</button>");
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
      expect(markup).toContain(`Not confirmed (${count})`);
    });
  }

  it("arms on the tap, removes the tap screen and rings for the order that came in silently", async () => {
    const { store, render, order, page, unlock } = await load(true);
    await store.receiveOrder(order("a", "Table 4"), () => undefined);
    expect(store.getCounterState().armed).toBe(false);
    expect(render()).toContain("Tap anywhere to turn the ring on");
    page.dispatchEvent(new Event("click"));
    await vi.waitFor(() => expect(store.getCounterState().armed).toBe(true));
    expect(unlock).toHaveBeenCalledWith(true);
    expect(render()).not.toContain("Tap anywhere");
    await vi.waitFor(() => expect(store.getCounterState().ringing).toBe(true));
    expect(render()).toContain('role="alertdialog"');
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

  it("sends a group order's friends with Confirm from the owner's list too, and the row says so", () => {
    const source = readFileSync("apps/owner/counter-ring/counter-ring-host.tsx", "utf8");
    expect(source).toContain('const stamp = action === "done" && lines?.stamp ? lines.groupStamps ? { group: lines.groupStamps } : {} : undefined;');
    expect(source).toContain('{friendsText(lines.groupStamps, locale === "ar")}</p>}');
  });
});
