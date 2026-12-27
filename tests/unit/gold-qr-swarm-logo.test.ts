import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

/**
 * The N mark in the swarm QR (vendor gold-qr-swarm.js) keeps its gold unless a caller passes inkLogo, which paints it in
 * the code's own gradient (owner, Dec 15: a café's own palette, readable on the paper like the code itself). Order codes
 * (NXO…) are drawn to be read by a camera: fewer, wider modules than the same length of any other text.
 */
const SOURCE = readFileSync(new URL("../../workers/phase1-foundation/public/profile-assets/site/assets/vendor/gold-qr-swarm.js", import.meta.url), "utf8");
const LOGO_GOLD = "#76551D";

function load() {
  const gradients: Array<{ at: number[]; stops: Array<[number, string]> }> = [];
  const dots: Array<{ x: number; width: number }> = [];
  const context = () => new Proxy({}, {
    get: (_target, key) => key === "roundRect" ? (x: number, _y: number, width: number) => dots.push({ x, width })
      : key === "createLinearGradient"
      ? (...at: number[]) => { const gradient = { at, stops: [] as Array<[number, string]>, addColorStop: (o: number, c: string) => gradient.stops.push([o, c]) }; gradients.push(gradient); return gradient; }
      : key === "getImageData" ? () => ({ data: new Uint8ClampedArray(4) }) : () => undefined,
    set: () => true,
  });
  const canvas = (qr?: string) => ({ getContext: context, closest: (sel: string) => (sel === "[data-qr]" && qr ? { dataset: { qr } } : null), style: {}, classList: { add() {}, remove() {} }, setAttribute() {}, removeAttribute() {}, width: 0, height: 0 });
  const sandbox: Record<string, unknown> = {
    document: { createElement: canvas }, Path2D: class { addPath() {} roundRect() {} rect() {} moveTo() {} lineTo() {} arc() {} closePath() {} }, requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    window: { matchMedia: () => ({ matches: false }), devicePixelRatio: 1 }, DOMMatrix: class {}, TextEncoder, Math, Uint8Array, Float64Array, Int32Array, Uint8ClampedArray,
  };
  sandbox.globalThis = sandbox;
  runInNewContext(SOURCE, sandbox);
  const swarm = sandbox.GoldQrSwarm as { mountGoldQrSwarm: (canvas: unknown, options: object) => { update: (o: object) => void } };
  return { dots, gradients, mount: (options: object, qr?: string) => swarm.mountGoldQrSwarm(canvas(qr), { value: "https://nextap.services/b/cafe", size: 240, shown: true, ...options }) };
}

/** The logo's own gradients are drawn in its 413 x 322 box (x1 113.9 or -7). */
const logoStops = (gradients: ReturnType<typeof load>["gradients"]) => gradients.filter((g) => g.at[0] === 113.9 || g.at[0] === -7).map((g) => g.stops);

describe("swarm QR logo colours", () => {
  const ink = { angle: Math.PI / 4, stops: [[0, "#123456"], [0.5, "#0b2035"], [1, "#123456"]] };

  it("keeps the gold N mark by default, also with a gradient for the modules", () => {
    const { gradients, mount } = load();
    mount({ gradient: ink });
    const logo = logoStops(gradients);
    expect(logo.length).toBeGreaterThan(0);
    for (const stops of logo) expect(stops[0]).toEqual([0, LOGO_GOLD]);
  });

  it("paints the N mark in the code's own gradient with inkLogo, and goes back to gold without it", () => {
    const { gradients, mount } = load();
    const qr = mount({ gradient: ink, inkLogo: true });
    const logo = logoStops(gradients);
    expect(logo.length).toBeGreaterThan(0);
    for (const stops of logo) expect(stops).toEqual(ink.stops);
    gradients.length = 0;
    qr.update({ inkLogo: false, value: "https://nextap.services/b/cafe-2" });
    const again = logoStops(gradients);
    expect(again.length).toBeGreaterThan(0);
    for (const stops of again) expect(stops[0]).toEqual([0, LOGO_GOLD]);
  });

  it("takes its colours, N mark included, from the nearest data-qr box when the caller gives no gradient (the guest page's Wi-Fi card)", () => {
    const { gradients, mount } = load();
    mount({}, "#f2b33d,#f8f4ec,#f2b33d");
    const logo = logoStops(gradients);
    expect(logo.length).toBeGreaterThan(0);
    for (const stops of logo) expect(stops).toEqual([[0, "#f2b33d"], [0.5, "#f8f4ec"], [1, "#f2b33d"]]);
    // a caller's own gradient wins over the box
    const other = load();
    other.mount({ gradient: ink }, "#f2b33d,#f8f4ec,#f2b33d");
    for (const stops of logoStops(other.gradients)) expect(stops[0]).toEqual([0, LOGO_GOLD]);
  });
});

describe("swarm QR order codes", () => {
  // the drawn dots' size and the code's width across, for a value as long as the longest order code
  const drawn = (value: string) => {
    const { dots, mount } = load();
    mount({ value, size: 306 });
    return { dot: dots[0]!.width, across: Math.max(...dots.map((d) => d.x + d.width)) - Math.min(...dots.map((d) => d.x)) };
  };

  it("draws an order code with fewer modules and wider dots; any other text as before", () => {
    // level H: 125 modules of 2 px with 1 px dots
    expect(drawn(`HTTPS:${"A".repeat(894)}`)).toEqual({ dot: 1, across: 125 * 2 - 1 });
    // level M: 93 modules of 3 px with 2.5 px dots
    expect(drawn(`NXO2:${"A".repeat(895)}`)).toEqual({ dot: 2.5, across: 93 * 3 - 0.5 });
  });
});

describe("swarm QR behind the N at rest", () => {
  /** The dots painted (with any opacity) once the code is at rest, with or without reduced motion. */
  const painted = (value: string, reduce: boolean) => {
    const dots: Array<[number, number, number]> = [];
    let path: Array<[number, number, number]> = [];
    const state: Record<string | symbol, unknown> = { globalAlpha: 1 };
    const context = new Proxy(state, {
      get: (target, key) => key in target ? target[key]
        : key === "beginPath" ? () => { path = []; }
        : key === "roundRect" ? (x: number, y: number, side: number) => path.push([x, y, side])
        : key === "fill" ? (shape?: unknown) => { if (!shape && (target.globalAlpha as number) > 0) dots.push(...path); }
        : key === "createLinearGradient" ? () => ({ addColorStop() {} })
        : () => undefined,
    });
    const canvas = () => ({ getContext: () => context, style: {}, classList: { add() {}, remove() {} }, setAttribute() {}, removeAttribute() {}, width: 0, height: 0 });
    const sandbox: Record<string, unknown> = {
      document: { createElement: canvas }, Path2D: class { roundRect() {} }, requestAnimationFrame: () => 0, cancelAnimationFrame() {},
      window: { matchMedia: () => ({ matches: reduce }), devicePixelRatio: 1 }, TextEncoder,
    };
    sandbox.globalThis = sandbox;
    runInNewContext(SOURCE, sandbox);
    (sandbox.GoldQrSwarm as { mountGoldQrSwarm: (canvas: unknown, options: object) => unknown }).mountGoldQrSwarm(canvas(), { value, size: 240, shown: true });
    return dots;
  };

  it.each([["a Wi-Fi code", "WIFI:T:WPA;S:Cafe-Guest;P:coffee2026;;", 1], ["an order code", `NXO2:${"A".repeat(300)}`, 0.9]])(
    "leaves no dot under the N of %s, the same with reduced motion as without", (_name, value, scale) => {
      // the logo's box: 0.22 of the drawing wide (90% of that for an order code), 322 by 413, in the middle
      const width = 0.22 * 240 * scale, height = width * (322 / 413);
      const under = ([x, y, side]: [number, number, number]) => Math.abs(x + side / 2 - 120) < (width + side) / 2 && Math.abs(y + side / 2 - 120) < (height + side) / 2;
      const moving = painted(value, false), still = painted(value, true);
      expect(moving.length).toBeGreaterThan(100);
      expect(still.filter(under)).toEqual([]);
      expect(still).toEqual(moving);
    });
});
