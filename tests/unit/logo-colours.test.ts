// Covers reading a logo's dominant colours: the pure pixel quantiser (browser-media/logo-colours.ts, pixels in and hex out, no DOM) and the canvas wrapper's sizing,
// and d1's reading of a logo image when the caller gave no colours (onboarding/logo-colours.ts, brand.ts): its colours feed the template ranking, a caller's win, invalid ones are ignored.
import { describe, expect, it } from "vitest";
import type { ClosedAnswer, ClosedQuestion, DecisionInput, DecisionModel } from "../../workers/phase1-foundation/src/bot/models";
import { dominantLogoColours } from "../../workers/phase1-foundation/src/browser-media/logo-colours";
import { logoSampleSize } from "../../workers/phase1-foundation/src/browser-media/logo-colours-canvas";
import { siteTemplates } from "../../workers/phase1-foundation/src/domain/site-templates";
import { suggestBrand, type BrandInput } from "../../workers/phase1-foundation/src/onboarding/brand";
import { logoColoursFromAnswer, LOGO_SWATCHES } from "../../workers/phase1-foundation/src/onboarding/logo-colours";
import type { BrandCopy, VisionTextModel } from "../../workers/phase1-foundation/src/onboarding/models";
import { rankTemplatesByColour } from "../../workers/phase1-foundation/src/onboarding/template-rank";

type Rgba = [number, number, number, number];
const WHITE: Rgba = [255, 255, 255, 255], CLEAR: Rgba = [0, 0, 0, 0], GREEN: Rgba = [31, 61, 43, 255], GOLD: Rgba = [201, 162, 74, 255], BLACK: Rgba = [10, 10, 10, 255];
/** A size x size image where `paint(x, y)` gives each pixel. */
function image(size: number, paint: (x: number, y: number) => Rgba) {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) data.set(paint(x, y), (y * size + x) * 4);
  return { data, width: size, height: size };
}
const inside = (x: number, y: number, from: number, to: number) => x >= from && x < to && y >= from && y < to;
/** A mark centred on `background`: a green disc-ish square (60% of the mark) with a gold square (25%) in its corner. */
const mark = (background: Rgba) => image(64, (x, y) => inside(x, y, 20, 44) ? (inside(x, y, 32, 44) && y >= 32 ? GOLD : GREEN) : background);

describe("logo colour quantiser (pure, no DOM)", () => {
  it("returns green then gold for a green and gold logo on white, and drops the white background", () => {
    const colours = dominantLogoColours(mark(WHITE));
    expect(colours).toEqual(["#1f3d2b", "#c9a24a"]);
    expect(colours).not.toContain("#ffffff");
  });

  it("ignores transparent pixels: the same logo on a clear background gives the same colours", () => {
    expect(dominantLogoColours(mark(CLEAR))).toEqual(["#1f3d2b", "#c9a24a"]);
    expect(dominantLogoColours(mark([255, 255, 255, 40]))).toEqual(["#1f3d2b", "#c9a24a"]); // nearly transparent counts as clear
    expect(dominantLogoColours(image(8, () => CLEAR))).toEqual([]);
  });

  it("keeps the order by pixel count, not by position", () => {
    const goldBig = image(64, (x, y) => inside(x, y, 16, 48) ? (x < 24 ? GREEN : GOLD) : WHITE);
    expect(dominantLogoColours(goldBig)).toEqual(["#c9a24a", "#1f3d2b"]);
  });

  it("keeps black when black is the logo and white is the page, and keeps a colour tile behind white text", () => {
    expect(dominantLogoColours(image(64, (x, y) => inside(x, y, 10, 54) ? BLACK : WHITE))).toEqual(["#0a0a0a"]);
    const tile = image(64, (x, y) => inside(x, y, 24, 40) ? WHITE : GREEN); // white glyph on a full-bleed green tile: the tile is the brand colour, not a plain page
    expect(dominantLogoColours(tile)).toEqual(["#1f3d2b", "#ffffff"]);
  });

  it("returns a one-colour image's colour (nothing else is left), merges near colours and ignores specks", () => {
    expect(dominantLogoColours(image(16, () => GREEN))).toEqual(["#1f3d2b"]);
    const noisy = image(64, (x, y) => inside(x, y, 12, 52) ? (x % 2 ? [32, 62, 44, 255] : GREEN) : WHITE); // two shades a few steps apart are one colour
    expect(dominantLogoColours(noisy)).toHaveLength(1);
    const speck = image(64, (x, y) => (x === 30 && y === 30 ? GOLD : inside(x, y, 12, 52) ? GREEN : WHITE)); // one gold pixel is under 2% of the logo
    expect(dominantLogoColours(speck)).toEqual(["#1f3d2b"]);
  });

  it("gives at most six colours, is deterministic, and refuses bad grids", () => {
    const stripes = image(64, (x) => [(Math.floor(x / 8) * 30) % 256, (Math.floor(x / 8) * 90) % 256, (Math.floor(x / 8) * 150) % 256, 255]); // eight distinct bands
    const first = dominantLogoColours(stripes);
    expect(first.length).toBeLessThanOrEqual(6);
    expect(first.length).toBeGreaterThan(1);
    expect(dominantLogoColours(stripes)).toEqual(first);
    for (const colour of first) expect(colour).toMatch(/^#[0-9a-f]{6}$/);
    expect(dominantLogoColours({ data: new Uint8ClampedArray(4), width: 4, height: 4 })).toEqual([]);
    expect(dominantLogoColours({ data: new Uint8ClampedArray(0), width: 0, height: 0 })).toEqual([]);
  });

  it("the canvas wrapper samples at most 64 px on the long side, keeping the shape and never upscaling", () => {
    expect(logoSampleSize(1000, 500)).toEqual({ width: 64, height: 32 });
    expect(logoSampleSize(30, 20)).toEqual({ width: 30, height: 20 });
    expect(logoSampleSize(1, 4000)).toEqual({ width: 1, height: 64 });
  });
});

describe("d1's reading of a logo image feeds the template ranking", () => {
  const green = LOGO_SWATCHES.find((swatch) => swatch.id === "dark_green")!, gold = LOGO_SWATCHES.find((swatch) => swatch.id === "gold")!;
  const answer = (questionId: string, ...options: Array<[string, number]>): ClosedAnswer => ({ questionId, ranked: options.map(([optionId, confidence]) => ({ optionId, confidence })) });
  const vision = { writeBrandCopy: async (): Promise<BrandCopy> => ({ options: [] }) } as unknown as VisionTextModel;
  const logo = { mimeType: "image/jpeg", bytes: new TextEncoder().encode("logo").buffer as ArrayBuffer };
  const input = (extra: Partial<BrandInput> = {}): BrandInput => ({ businessName: "Griffin", pageLanguage: "en", images: [], texts: ["a cosy cafe"], links: [], palettes: [],
    preset: { fulfilmentModes: [] } as unknown as BrandInput["preset"], cartEntitled: false, batch: false, ...extra });
  /** A stand-in d1: every call is recorded; the logo's call (the one with the colour question) is answered by `logoReply`, the rest are clean with no other answer. */
  function d1(logoReply: ClosedAnswer[] | "refuse" = []) {
    const calls: Array<{ hasImage: boolean; questions: ClosedQuestion[] }> = [];
    const model: DecisionModel = { classify: async (call: DecisionInput) => {
      calls.push({ hasImage: Boolean(call.image), questions: call.questions });
      const isLogo = call.questions.some((question) => question.id === "logo_colour");
      if (logoReply === "refuse") return isLogo ? [answer("guard", ["instructions", 0.95])] : [answer("guard", ["clean", 0.99])];
      return [answer("guard", ["clean", 0.99]), ...(isLogo ? logoReply : [])];
    } };
    return { model, calls };
  }
  const ranked = (colours: string[]) => rankTemplatesByColour(colours, siteTemplates, 6).map((entry) => entry.id);

  it("uses the colours d1 names for the logo when the caller gave none, dominant first, and ranks templates by them", async () => {
    const { model, calls } = d1([answer("logo_colour", ["dark_green", 0.55], ["gold", 0.35], ["white", 0.05])]);
    const result = await suggestBrand({ decision: model, vision }, input({ logo }));
    expect(result.logoColors).toEqual([green.hex, gold.hex]);
    expect(result.templateChoice).toMatchObject({ source: "colour", candidates: ranked([green.hex, gold.hex]), closest: ranked([green.hex, gold.hex])[0] });
    expect(result.templateIds[0]).toBe(ranked([green.hex, gold.hex])[0]);
    // the logo's own call carries the guard and the colour question (no mood: the candidates do not exist yet); the text input then gets the mood among the six
    expect(calls.map((call) => call.questions.map((question) => question.id).filter((id) => ["guard", "logo_colour", "mood"].includes(id)))).toEqual([["guard", "logo_colour"], ["guard", "mood"]]);
    expect(calls[0]!.hasImage).toBe(true);
    expect(calls).toHaveLength(2);
  });

  it("asks nothing about the logo when the caller supplied colours, and the caller's colours win", async () => {
    const { model, calls } = d1([answer("logo_colour", ["red", 0.9])]);
    const result = await suggestBrand({ decision: model, vision }, input({ logo, logoColors: [green.hex, gold.hex] }));
    expect(calls).toHaveLength(1);
    expect(calls.some((call) => call.hasImage)).toBe(false);
    expect(result.logoColors).toEqual([green.hex, gold.hex]);
  });

  it("ignores an invalid or weak d1 reading: no colour match, the old template question", async () => {
    for (const reply of [[], [answer("logo_colour", ["not-a-swatch", 0.9], ["#12345", 0.8])], [answer("logo_colour", ["green", 0.1], ["red", 0.05])], [answer("logo_colour", ["green", Number.NaN])]]) {
      const { model } = d1(reply);
      const result = await suggestBrand({ decision: model, vision }, input({ logo, images: [{ mimeType: "image/jpeg", bytes: new TextEncoder().encode("place").buffer as ArrayBuffer }] }));
      expect(result.logoColors).toEqual([]);
      expect(result.templateChoice).toEqual({ source: "look", closest: null, candidates: [], chooseAnother: true });
    }
  });

  it("falls back to d1's reading when the caller's colours are all invalid, and a logo the guard refuses refuses the suggestion", async () => {
    const { model } = d1([answer("logo_colour", ["dark_green", 0.8])]);
    expect((await suggestBrand({ decision: model, vision }, input({ logo, logoColors: ["nope", "#12"] }))).logoColors).toEqual([green.hex]);
    expect(await suggestBrand({ decision: d1("refuse").model, vision }, input({ logo }))).toMatchObject({ refused: true, templateIds: [], logoColors: [] });
  });

  it("turns an answer into at most three swatch colours of our own table, whatever the model sends", () => {
    expect(logoColoursFromAnswer(answer("logo_colour", ["red", 0.3], ["blue", 0.3], ["green", 0.2], ["navy", 0.16], ["gold", 0.15]))).toHaveLength(3);
    expect(logoColoursFromAnswer(answer("logo_colour", ["#ff0000", 0.9], ["red", 0.4]))).toEqual([LOGO_SWATCHES[0]!.hex]);
    expect(logoColoursFromAnswer(undefined)).toEqual([]);
  });
});
