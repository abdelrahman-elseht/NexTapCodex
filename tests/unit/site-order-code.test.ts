import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";

// The waiter's order code (group-cart.js SiteWaiterCode) is drawn once per order and kept: opening it again, from the
// receipt or the waiting order's card, puts the same drawing back without playing its animation again.
const script = readFileSync(new URL("../../workers/phase1-foundation/public/profile-assets/site/group-cart.js", import.meta.url), "utf8");

function page() {
  const mounts: { value: string; ratio: number }[] = [];
  const plays: string[] = [];
  const placed: unknown[] = [];
  const element = (): Record<string, unknown> => ({
    style: {}, append: () => undefined, addEventListener: () => undefined, set innerHTML(_html: string) { /* the window's text */ },
    querySelector: (selector: string) => (selector === "[data-gc-slot]" ? { replaceWith: (holder: unknown) => placed.push(holder) } : null),
  });
  const dialog = { ...element(), open: false, showModal() { dialog.open = true; } };
  const context = createContext({
    document: {
      documentElement: { lang: "en" },
      head: { append: () => undefined },
      body: { append: () => undefined },
      createElement: (tag: string) => (tag === "dialog" ? dialog : element()),
      getElementById: () => null,
    },
    addEventListener: () => undefined,
    __nextapSiteData: { catalog: { pageId: "page-1" } },
    SiteEscape: { html: (value: string) => value },
    SiteCartOrder: {},
    devicePixelRatio: 3,
    innerWidth: 390,
    requestIdleCallback: (run: () => void) => run(),
    requestAnimationFrame: (run: () => void) => run(),
    GoldQrSwarm: {
      mountGoldQrSwarm: (_canvas: unknown, options: { value: string }) => {
        mounts.push({ value: options.value, ratio: (context as { devicePixelRatio: number }).devicePixelRatio });
        return { update: ({ shown }: { shown: boolean }) => { if (shown) plays.push(options.value); } };
      },
    },
    TextEncoder, TextDecoder, btoa, atob, JSON, Promise, Math, Object, Map,
  });
  (context as { window?: unknown }).window = context;
  runInContext(script, context);
  const code = (context as unknown as { SiteWaiterCode: (body: unknown, ready?: string) => void }).SiteWaiterCode;
  return { code, mounts, plays, placed, ratio: () => (context as { devicePixelRatio: number }).devicePixelRatio };
}
const settle = () => new Promise(resolve => setTimeout(resolve, 10));
const body = (item: string) => ({ idempotencyKey: "00000000-0000-4000-8000-000000000001", tableNumber: "4", items: [{ name: item, quantity: 1 }] });

describe("order code: drawn ahead and kept", () => {
  it("draws ahead once, then every opening shows that drawing and plays its animation only the first time", async () => {
    const view = page();
    view.code(body("Latte"), "ready");
    view.code(body("Latte"), "ready");
    await settle();
    expect(view.mounts).toHaveLength(1);
    expect(view.plays).toHaveLength(0);   // drawn hidden, not played

    view.code(body("Latte"));
    await settle();
    view.code(body("Latte"));
    await settle();
    expect(view.mounts).toHaveLength(1);
    expect(view.plays).toHaveLength(1);
    expect(view.placed[0]).toBe(view.placed[1]);
  });

  it("draws a new code only when the order changes, at 2x at most, and leaves the screen's ratio as it was", async () => {
    const view = page();
    view.code(body("Latte"));
    await settle();
    view.code(body("Tea"));
    await settle();
    expect(view.mounts).toHaveLength(2);
    expect(view.mounts.every(m => m.ratio === 2)).toBe(true);
    expect(view.ratio()).toBe(3);
  });
});
