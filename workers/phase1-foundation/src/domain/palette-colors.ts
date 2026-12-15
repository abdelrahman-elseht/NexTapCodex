// Owns palette colour maths: WCAG contrast, the text/background pairs the guest, waiter and free-item pages draw from a
// palette, the fix that makes a palette pass them, and the creator's "one brand colour (and an optional accent)" start.
// Pure, no I/O: the Worker uses it at publish time (profile-ui/site/site-palette.ts, waiter-page.ts, free-item-page.ts)
// and on palette saves (domain/palettes.ts); the staff palette creator (apps/staff/features/presentation.tsx) and the
// owner's palette preview run the same code in the browser, so what staff see is what guests get.
// Excludes where the tokens are written (site-palette.ts) and palette storage (palettes.ts).

export type Rgb = [number, number, number];

const HEX = /^#[0-9a-f]{6}$/i;
export const isHexColor = (value: unknown): value is string => typeof value === "string" && HEX.test(value.trim());
export const rgbOf = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const clamp = (value: number) => Math.max(0, Math.min(255, Math.round(value)));
export const hexOf = (rgb: Rgb) => "#" + rgb.map((c) => clamp(c).toString(16).padStart(2, "0")).join("");
/** Scales towards black (factor < 1) or brightens (factor > 1). */
export const scale = (rgb: Rgb, factor: number): Rgb => rgb.map((c) => clamp(c * factor)) as Rgb;
/** Mixes towards white by share. */
export const lighten = (rgb: Rgb, share: number): Rgb => rgb.map((c) => clamp(c + (255 - c) * share)) as Rgb;
/** `top` painted at `alpha` over `under`. */
const over = (top: Rgb, alpha: number, under: Rgb): Rgb => top.map((c, i) => clamp(c * alpha + under[i]! * (1 - alpha))) as Rgb;

const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map((c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** WCAG 2 contrast ratio of two colours (1 to 21). */
export const contrastRatio = (a: Rgb, b: Rgb) => {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m) as [number, number];
  return (x + 0.05) / (y + 0.05);
};

/** WCAG AA: 4.5:1 for normal text, 3:1 for large text and UI marks. */
export const TEXT_CONTRAST = 4.5;
export const UI_CONTRAST = 3;

/** The template's fixed light colours (site.css): --white (paper, cream text), --secondary (cream bands), --surface-soft. */
const PAPER: Rgb = [0xf8, 0xf4, 0xec];
const CREAM_BAND: Rgb = [0xe7, 0xda, 0xc3];
const SURFACE_SOFT: Rgb = [0xf7, 0xf0, 0xe2];
const WHITE: Rgb = [255, 255, 255];

/** Every colour the pages take from a palette, derived from its two stored colours. */
export interface PaletteTokens {
  /** --primary: bars, buttons, headings, the page itself. */
  primary: Rgb;
  /** --accent: the gold of the template (prices and counts on the main colour, offer buttons, dots). */
  accent: Rgb;
  /** --announcement: the update bar (cream text). */
  announcement: Rgb;
  /** --ink: dark text and the plus on accent buttons (template #2d0917). */
  ink: Rgb;
  /** --ink-dark: the receipt's dark buttons (template #2a1520). */
  inkDark: Rgb;
  /** The burgundy glass tones (site.css --g-*), as in the template's proportions. */
  gDeep: Rgb; gLift: Rgb; gShade: Rgb; gBase: Rgb; gSheen: Rgb;
  /** site.css --tint-deep (photos, template 33 9 22), --tint-panel (offer panel, 45 9 23), --tint-hero (32 7 19) and
   * --tint-shade (the light shade over photos, 31 15 20). */
  tint: Rgb; panel: Rgb; heroTint: Rgb; shade: Rgb;
}

/** Derives the tokens from a primary and accent as they are (no contrast fix; see readablePalette). */
export function paletteTokens(primary: Rgb, accent: Rgb): PaletteTokens {
  return {
    primary, accent,
    announcement: scale(primary, 1.42),
    ink: scale(primary, 0.62),
    inkDark: scale(primary, 0.58),
    gDeep: scale(primary, 0.8), gLift: lighten(primary, 0.03), gShade: scale(primary, 0.73), gBase: scale(primary, 0.47),
    gSheen: lighten(primary, 0.33),
    tint: scale(primary, 0.45), panel: scale(primary, 0.62), heroTint: scale(primary, 0.44),
    shade: scale(primary, 0.43),
  };
}

export type PalettePage = "guest" | "waiter" | "free-item";
/** One text (or UI mark) colour over one background that a page draws from the palette. */
export interface PalettePair {
  id: string; page: PalettePage; label: string; minimum: number;
  fg: (t: PaletteTokens) => Rgb; bg: (t: PaletteTokens) => Rgb;
}

/**
 * The pairs that depend on the palette (pairs of two fixed template colours are not listed). Light text on the main
 * colour is cream (--white) on the guest page and white on the waiter and free-item pages; dark text on light is the
 * main colour. Text over photos is left out: the photo decides it.
 */
export const PALETTE_PAIRS: readonly PalettePair[] = [
  { id: "cream-on-main", page: "guest", label: "Cream text on the main colour (bars, buttons, footer)", minimum: TEXT_CONTRAST, fg: () => PAPER, bg: (t) => t.primary },
  { id: "muted-on-main", page: "guest", label: "Soft cream text on the main colour (second lines)", minimum: TEXT_CONTRAST, fg: (t) => over(PAPER, 0.7, t.primary), bg: (t) => t.primary },
  { id: "main-on-paper", page: "guest", label: "Main colour text on the cream page", minimum: TEXT_CONTRAST, fg: (t) => t.primary, bg: () => PAPER },
  { id: "main-on-band", page: "guest", label: "Main colour text on the beige bands (quick actions, payment)", minimum: TEXT_CONTRAST, fg: (t) => t.primary, bg: () => CREAM_BAND },
  { id: "main-on-soft", page: "guest", label: "Main colour text on soft fields (cart total)", minimum: TEXT_CONTRAST, fg: (t) => t.primary, bg: () => SURFACE_SOFT },
  { id: "badge-on-main", page: "guest", label: "White cart count on the main colour", minimum: TEXT_CONTRAST, fg: () => WHITE, bg: (t) => t.primary },
  { id: "accent-on-main", page: "guest", label: "Accent text on the main colour (prices, offer counts, badges)", minimum: TEXT_CONTRAST, fg: (t) => t.accent, bg: (t) => t.primary },
  { id: "accent-on-glass", page: "guest", label: "Accent prices on the menu cards' glass", minimum: TEXT_CONTRAST, fg: (t) => t.accent, bg: (t) => t.gLift },
  { id: "main-on-accent", page: "guest", label: "Main colour text on accent buttons (offer button, deal badge)", minimum: TEXT_CONTRAST, fg: (t) => t.primary, bg: (t) => t.accent },
  { id: "ink-on-accent", page: "guest", label: "Dark text and the plus on the accent add button (Sold out)", minimum: TEXT_CONTRAST, fg: (t) => t.ink, bg: (t) => t.accent },
  { id: "cream-on-announcement", page: "guest", label: "Cream text on the update bar", minimum: TEXT_CONTRAST, fg: () => PAPER, bg: (t) => t.announcement },
  { id: "cream-on-ink-dark", page: "guest", label: "Cream text on the receipt's dark button", minimum: TEXT_CONTRAST, fg: () => PAPER, bg: (t) => t.inkDark },
  { id: "accent-on-glass-bar", page: "guest", label: "Accent bubble on the bottom bar's glass", minimum: UI_CONTRAST, fg: (t) => t.accent, bg: (t) => t.gBase },
  { id: "white-on-main", page: "waiter", label: "White text on the main colour (header, main button)", minimum: TEXT_CONTRAST, fg: () => WHITE, bg: (t) => t.primary },
  { id: "main-on-white", page: "waiter", label: "Main colour text on white buttons", minimum: TEXT_CONTRAST, fg: (t) => t.primary, bg: () => WHITE },
  { id: "title-on-white", page: "free-item", label: "Main colour title on the white card", minimum: TEXT_CONTRAST, fg: (t) => t.primary, bg: () => WHITE },
];

export interface PairResult { id: string; page: PalettePage; label: string; minimum: number; ratio: number; passes: boolean }

/** Every pair's contrast for the given tokens (ratios rounded down to 2 decimals, as shown to staff). */
export function checkPaletteTokens(tokens: PaletteTokens): PairResult[] {
  return PALETTE_PAIRS.map((pair) => {
    const ratio = contrastRatio(pair.fg(tokens), pair.bg(tokens));
    return { id: pair.id, page: pair.page, label: pair.label, minimum: pair.minimum, ratio: Math.floor(ratio * 100) / 100,
      passes: ratio >= pair.minimum };
  });
}

/** True when a stored pair passes every pair as it is. */
export const palettePasses = (primary: string, accent: string) =>
  isHexColor(primary) && isHexColor(accent) && checkPaletteTokens(readableTokens(rgbOf(primary), rgbOf(accent))).every((pair) => pair.passes);

/** Darkens a colour in small steps until it reads against every given colour (or 40 steps pass). */
const darkUntil = (rgb: Rgb, against: Rgb[], minimum = TEXT_CONTRAST): Rgb => {
  let out = rgb;
  for (let step = 0; step < 40 && against.some((other) => contrastRatio(out, other) < minimum); step += 1) out = scale(out, 0.95);
  return out;
};

/**
 * The tokens with the derived dark tones darkened just enough for their own cream text (announcement, ink-dark) and the
 * ink for the accent. They depend only on the stored pair, so a palette that passes renders the same everywhere.
 */
export function readableTokens(primary: Rgb, accent: Rgb): PaletteTokens {
  const tokens = paletteTokens(primary, accent);
  return { ...tokens, announcement: darkUntil(tokens.announcement, [PAPER]), inkDark: darkUntil(tokens.inkDark, [PAPER]),
    ink: darkUntil(tokens.ink, [accent]) };
}

const primaryFails = (t: PaletteTokens) => checkPaletteTokens(t).some((r) => !r.passes && PRIMARY_PAIRS.has(r.id));
const accentFails = (t: PaletteTokens) => checkPaletteTokens(t).some((r) => !r.passes && !PRIMARY_PAIRS.has(r.id));
/** The pairs that only the main colour decides (light text on it, it on light colours). */
const PRIMARY_PAIRS = new Set(["cream-on-main", "muted-on-main", "main-on-paper", "main-on-band", "main-on-soft", "badge-on-main",
  "white-on-main", "main-on-white", "title-on-white", "cream-on-announcement", "cream-on-ink-dark"]);

export interface ReadablePalette {
  primary: string; accent: string;
  /** False when the colours had to move to pass. */
  unchanged: boolean;
  /** False when no small change could make every pair pass (the creator then refuses to save). */
  passes: boolean;
  pairs: PairResult[];
}

/**
 * The nearest palette that passes every pair: the main colour darkens in 5% steps until light text reads on it and it
 * reads on the light colours; the accent lightens towards white until it reads with the main colour; if the accent runs
 * out of room, the main colour darkens further. A palette that already passes comes back unchanged (so presets that pass,
 * and the template, render exactly as before).
 */
export function readablePalette(primaryHex: string, accentHex: string): ReadablePalette {
  let primary = rgbOf(primaryHex.trim());
  let accent = rgbOf(accentHex.trim());
  for (let round = 0; round < 60; round += 1) {
    const tokens = readableTokens(primary, accent);
    if (primaryFails(tokens)) { primary = scale(primary, 0.95); continue; }
    if (!accentFails(tokens)) break;
    const lighter = lighten(accent, 0.08);
    if (lighter.some((c, i) => c !== accent[i]) && luminance(accent) < 0.85) accent = lighter;
    else primary = scale(primary, 0.95);
  }
  const outPrimary = hexOf(primary);
  const outAccent = hexOf(accent);
  const pairs = checkPaletteTokens(readableTokens(primary, accent));
  const unchanged = outPrimary === primaryHex.trim().toLowerCase() && outAccent === accentHex.trim().toLowerCase();
  return { primary: outPrimary, accent: outAccent, unchanged, passes: pairs.every((pair) => pair.passes), pairs };
}

const hslOf = ([r, g, b]: Rgb): [number, number, number] => {
  const [x, y, z] = [r / 255, g / 255, b / 255];
  const max = Math.max(x, y, z); const min = Math.min(x, y, z); const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min; const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === x ? ((y - z) / d + (y < z ? 6 : 0)) : max === y ? (z - x) / d + 2 : (x - y) / d + 4;
  return [h * 60, s, l];
};
const rgbOfHsl = (h: number, s: number, l: number): Rgb => {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)].map((v) => clamp(v * 255)) as Rgb;
};

/**
 * The creator's start from one brand colour: the brand colour is the main colour, and the accent (when staff give none)
 * is a light, warm companion like the template's gold on burgundy: the brand's hue turned 35 degrees towards yellow,
 * moderately saturated and light. Both then go through readablePalette.
 */
export function paletteFromBrand(brandHex: string, accentHex?: string | null): ReadablePalette {
  const brand = brandHex.trim().toLowerCase();
  let accent = accentHex?.trim().toLowerCase() ?? "";
  if (!isHexColor(accent)) {
    const [h, s] = hslOf(rgbOf(brand));
    // Turn towards 45 degrees (gold) by up to 35 degrees along the shorter way round the colour wheel.
    const towards = ((45 - h + 540) % 360) - 180;
    const hue = (h + Math.max(-35, Math.min(35, towards)) + 360) % 360;
    accent = hexOf(rgbOfHsl(hue, Math.max(0.45, Math.min(0.7, s)), 0.7));
  }
  return readablePalette(brand, accent);
}

/**
 * For pages that write the two colours as they are (waiter and free-item pages): the stored pair, untouched (same
 * spelling) when it passes or is not a pair of colours, else its readable version.
 */
export function readablePair<T extends string | null | undefined>(primary: T, accent: T): { primary: T | string; accent: T | string } {
  if (!isHexColor(primary) || !isHexColor(accent)) return { primary, accent };
  const readable = readablePalette(primary, accent);
  return readable.unchanged ? { primary, accent } : { primary: readable.primary, accent: readable.accent };
}

/** The template's own pairs (stored default palette, site.css, and the waiter and free-item pages' fallback). */
const TEMPLATE_MAINS = new Set(["#490f24", "#491024"]);
const TEMPLATE_ACCENTS = new Set(["#d7ad58", "#c9a34e"]);
export const isTemplatePair = (primary: string, accent: string) =>
  TEMPLATE_MAINS.has(primary.trim().toLowerCase()) && TEMPLATE_ACCENTS.has(accent.trim().toLowerCase());

/** The cream the guest page puts on its main colour (site.css --white). */
export const CREAM = "#f8f4ec";

/**
 * NexTap's QR codes in a café's palette (owner, Dec 15): on white paper (waiter and free-item pages) the modules run from
 * the main colour to its dark ink, both dark on white; on the main colour (the guest page's Wi-Fi card) they run from the
 * accent to cream, as the template's gold runs on burgundy. Every stop is a checked contrast pair of a readable palette
 * (main-on-white, accent-on-main, cream-on-main, at least 4.5:1), so the code stays scannable. Null for the template's own
 * colours, which keep NexTap's gold gradient. Takes the readable pair (readablePair / the guest page's emitted colours).
 */
export function qrStops(primary: string, accent: string, paper: "white" | "main"): string[] | null {
  if (!isHexColor(primary) || !isHexColor(accent) || isTemplatePair(primary, accent)) return null;
  const main = primary.trim().toLowerCase();
  const accentHex = accent.trim().toLowerCase();
  return paper === "white" ? [main, hexOf(scale(rgbOf(main), 0.62)), main] : [accentHex, CREAM, accentHex];
}
