import { describe, expect, it } from "vitest";
import {
  PALETTE_PAIRS, CREAM, checkPaletteTokens, contrastRatio, isTemplatePair, palettePasses, qrStops, paletteFromBrand, readablePair, readablePalette, readableTokens, rgbOf,
  type Rgb,
} from "../../workers/phase1-foundation/src/domain/palette-colors";

/** An independent WCAG 2 ratio, so the module's own maths is not checked against itself. */
const ratio = (a: string, b: string) => {
  const lum = (hex: string) => {
    const [r, g, b2] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b2!;
  };
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m) as [number, number];
  return (x + 0.05) / (y + 0.05);
};

/** The seeded palettes (migration 0012) and the template pair. */
const presets: Record<string, [string, string]> = {
  default: ["#491024", "#D7AD58"], template: ["#490f24", "#d7ad58"], oliveInk: ["#3f4a2b", "#c8a45d"],
  terracotta: ["#a4502f", "#e2b07a"], harbor: ["#1f4e6b", "#8fc1d4"], berry: ["#6b1f4a", "#e3a1c4"],
};

/** 12 hues x 5 lightness steps x 3 saturations, plus greys, white and black. */
const brandColours = (() => {
  const out = ["#000000", "#ffffff", "#808080", "#c0c0c0", "#333333"];
  for (let hue = 0; hue < 360; hue += 30) for (const l of [0.15, 0.3, 0.5, 0.7, 0.9]) for (const s of [0.3, 0.7, 1]) {
    const a = s * Math.min(l, 1 - l);
    const f = (n: number) => { const k = (n + hue / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, Math.min(9 - k, 1))); };
    out.push("#" + [f(0), f(8), f(4)].map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join(""));
  }
  return out;
})();

describe("palette colours", () => {
  it("computes WCAG contrast", () => {
    expect(contrastRatio([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 5);
    expect(contrastRatio([255, 255, 255], [255, 255, 255])).toBe(1);
    expect(contrastRatio(rgbOf("#777777"), [255, 255, 255])).toBeCloseTo(4.48, 2);
  });

  it("lists every pair once, each at 4.5:1 for text or 3:1 for a UI mark", () => {
    expect(new Set(PALETTE_PAIRS.map((pair) => pair.id)).size).toBe(PALETTE_PAIRS.length);
    for (const pair of PALETTE_PAIRS) expect([4.5, 3]).toContain(pair.minimum);
    expect(PALETTE_PAIRS.map((pair) => pair.page)).toEqual(expect.arrayContaining(["guest", "waiter", "free-item"]));
  });

  it("leaves the template's own palette and every preset that passes exactly as stored", () => {
    for (const name of ["default", "template", "berry"]) {
      const [primary, accent] = presets[name]!;
      const result = readablePalette(primary, accent);
      expect(result, name).toMatchObject({ unchanged: true, passes: true, primary: primary.toLowerCase(), accent: accent.toLowerCase() });
      expect(readablePair(primary, accent), name).toEqual({ primary, accent });
    }
    // the waiter and free-item pages' fallback pair (no palette stored) is unchanged too
    expect(readablePair("#490f24", "#c9a34e")).toEqual({ primary: "#490f24", accent: "#c9a34e" });
  });

  it("fixes every preset so that every pair passes, and refuses the failing ones as stored", () => {
    for (const [name, [primary, accent]] of Object.entries(presets)) {
      const result = readablePalette(primary, accent);
      expect(result.passes, name).toBe(true);
      for (const pair of result.pairs) expect(pair.ratio, `${name}: ${pair.label}`).toBeGreaterThanOrEqual(pair.minimum);
      expect(palettePasses(result.primary, result.accent), name).toBe(true);
    }
    // e2e Dec 15: Terracotta (3 pairs) and Olive ink (accent on main) failed
    expect(palettePasses("#a4502f", "#e2b07a")).toBe(false);
    expect(palettePasses("#3f4a2b", "#c8a45d")).toBe(false);
    expect(readablePalette("#a4502f", "#e2b07a")).toMatchObject({ primary: "#793b23", accent: "#e8c198", unchanged: false });
    expect(readablePalette("#3f4a2b", "#c8a45d")).toMatchObject({ primary: "#3f4a2b", accent: "#d4b881", unchanged: false });
    // the fixed main colour and accent read with each other by an independent ratio too
    expect(ratio("#793b23", "#e8c198")).toBeGreaterThanOrEqual(4.5);
    expect(ratio("#3f4a2b", "#d4b881")).toBeGreaterThanOrEqual(4.5);
    expect(ratio("#793b23", "#f8f4ec")).toBeGreaterThanOrEqual(4.5);
  });

  it(`makes a palette that passes every pair from each of ${brandColours.length} brand colours, with and without an accent`, () => {
    const accents = ["#ffd166", "#f2b33d", "#8fc1d4", "#e3a1c4", "#ffffff", "#c8a45d", "#000000", "#d7ad58"];
    let index = 0;
    for (const brand of brandColours) {
      for (const result of [paletteFromBrand(brand), paletteFromBrand(brand, accents[index++ % accents.length])]) {
        expect(result.passes, `${brand} -> ${result.primary} / ${result.accent}`).toBe(true);
        // what is saved passes the server's check as it is, and the pages show it unchanged
        expect(palettePasses(result.primary, result.accent), brand).toBe(true);
        expect(readablePalette(result.primary, result.accent).unchanged, brand).toBe(true);
        // an independent check of the pairs that use only the two saved colours and the fixed template colours
        expect(ratio(result.accent, result.primary), `${brand} accent on main`).toBeGreaterThanOrEqual(4.5);
        expect(ratio("#f8f4ec", result.primary), `${brand} cream on main`).toBeGreaterThanOrEqual(4.5);
        expect(ratio(result.primary, "#e7dac3"), `${brand} main on beige band`).toBeGreaterThanOrEqual(4.5);
        expect(ratio(result.primary, "#ffffff"), `${brand} main on white`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("keeps a brand colour that already passes, and suggests a light accent when none is given", () => {
    const result = paletteFromBrand("#1f4e6b");
    expect(result.primary).toBe("#1f4e6b");
    const accent = rgbOf(result.accent) as Rgb;
    expect(contrastRatio(accent, [0, 0, 0])).toBeGreaterThan(contrastRatio(accent, [255, 255, 255]));
  });

  it("darkens the derived tones only as far as their own text needs", () => {
    const tokens = readableTokens(rgbOf("#a4502f"), rgbOf("#e2b07a"));
    expect(contrastRatio(tokens.announcement, rgbOf("#f8f4ec"))).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(tokens.ink, tokens.accent)).toBeGreaterThanOrEqual(4.5);
    expect(checkPaletteTokens(tokens).filter((pair) => !pair.passes).map((pair) => pair.id)).toEqual(expect.arrayContaining(["accent-on-main"]));
  });
  it("draws QR codes in the palette's own colours, dark on white and light on the main colour, every stop readable", () => {
    for (const [primary, accent] of [["#491024", "#D7AD58"], ["#490f24", "#c9a34e"]]) {
      expect(isTemplatePair(primary!, accent!)).toBe(true);
      expect(qrStops(primary!, accent!, "white")).toBeNull();
      expect(qrStops(primary!, accent!, "main")).toBeNull();
    }
    expect(qrStops("not a colour", "#ffffff", "white")).toBeNull();
    const pairs: [string, string][] = [...Object.values(presets), ...brandColours.map((brand) => [brand, "#d7ad58"] as [string, string])];
    for (const [brand, given] of pairs) {
      const { primary, accent } = readablePalette(brand, given);
      if (isTemplatePair(primary, accent)) continue;
      for (const stop of qrStops(primary, accent, "white")!) expect(ratio(stop, "#ffffff"), `${brand} QR on white`).toBeGreaterThanOrEqual(4.5);
      for (const stop of qrStops(primary, accent, "main")!) expect(ratio(stop, primary), `${brand} QR on main`).toBeGreaterThanOrEqual(4.5);
    }
    expect(qrStops("#123456", "#ABCDEF", "main")).toEqual(["#abcdef", CREAM, "#abcdef"]);
    expect(qrStops("#123456", "#ABCDEF", "white")).toEqual(["#123456", "#0b2035", "#123456"]);
  });
});
