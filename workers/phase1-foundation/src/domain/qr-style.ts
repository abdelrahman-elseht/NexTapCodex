// Owns the look of a business's profile QR that NexTap staff set: the dot gradient, the centre logo (NexTap N, the business's
// own logo, or none), its size step and its shape. The default is the Wi-Fi QR's look. Stored as JSON on
// business_brand_settings.qr_style_json (null means the default). Excludes drawing (apps/shared/qr/branded-qr.ts) and storage.
// Plain checks with no zod, so the owner and staff apps can import it without extra weight.

export type QrGradientDirection = "diagonal" | "horizontal" | "vertical";
export type QrLogoChoice = "nextap" | "business" | "none";
export type QrLogoShape = "square" | "circle";

export interface QrStyle {
  /** Three gradient stops, start, middle and end, as #RRGGBB. */
  colors: [string, string, string];
  direction: QrGradientDirection;
  logo: QrLogoChoice;
  /** 1 (smallest) to QR_LOGO_SIZE_STEPS.length (largest). 3 is the Wi-Fi QR's size. */
  logoSize: number;
  logoShape: QrLogoShape;
}

/** Share of the code's modules the logo and its one-module pad may cover, per size step. Step 3 is the Wi-Fi QR's 0.09.
 * The largest step is the biggest that every code version from 1 to 13 still decodes with at level H (tests/unit/branded-qr.test.ts). */
export const QR_LOGO_SIZE_STEPS = [0.05, 0.07, 0.09, 0.11, 0.13] as const;

export const DEFAULT_QR_STYLE: QrStyle = {
  colors: ["#B88A32", "#F6DEA0", "#C9A34E"],
  direction: "diagonal",
  logo: "nextap",
  logoSize: 3,
  logoShape: "square",
};

const HEX = /^#[0-9A-F]{6}$/;
const DIRECTIONS: readonly string[] = ["diagonal", "horizontal", "vertical"];
const LOGOS: readonly string[] = ["nextap", "business", "none"];
const SHAPES: readonly string[] = ["square", "circle"];

/** The style when the value is a valid one (colors upper-cased), otherwise null. Unknown keys make it invalid. */
export function readQrStyle(value: unknown): QrStyle | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (Object.keys(record).some((key) => !["colors", "direction", "logo", "logoSize", "logoShape"].includes(key))) return null;
  const { colors, direction, logo, logoSize, logoShape } = record;
  if (!Array.isArray(colors) || colors.length !== 3) return null;
  const upper = colors.map((color) => typeof color === "string" ? color.toUpperCase() : "");
  if (!upper.every((color) => HEX.test(color))) return null;
  if (typeof direction !== "string" || !DIRECTIONS.includes(direction)) return null;
  if (typeof logo !== "string" || !LOGOS.includes(logo)) return null;
  if (typeof logoShape !== "string" || !SHAPES.includes(logoShape)) return null;
  if (typeof logoSize !== "number" || !Number.isInteger(logoSize) || logoSize < 1 || logoSize > QR_LOGO_SIZE_STEPS.length) return null;
  return { colors: [upper[0]!, upper[1]!, upper[2]!], direction: direction as QrGradientDirection, logo: logo as QrLogoChoice,
    logoSize, logoShape: logoShape as QrLogoShape };
}

/** A stored JSON value as a style; anything missing or unreadable is the default. */
export function storedQrStyle(json: string | null | undefined): QrStyle {
  if (!json) return DEFAULT_QR_STYLE;
  try {
    return readQrStyle(JSON.parse(json)) ?? DEFAULT_QR_STYLE;
  } catch {
    return DEFAULT_QR_STYLE;
  }
}

export function isDefaultQrStyle(style: QrStyle): boolean {
  return JSON.stringify(style) === JSON.stringify(DEFAULT_QR_STYLE);
}

/** WCAG contrast of a color against white. The dots are read against the white background. */
export function contrastOnWhite(hex: string): number {
  const channel = (index: number) => {
    const value = parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2);
  return 1.05 / (luminance + 0.05);
}

/** True when the gradient is, on average, lighter than the Wi-Fi gold: phones may struggle to read it. Advice only. */
export function qrColorsMayNotScan(colors: readonly string[]): boolean {
  const average = (list: readonly string[]) => list.reduce((sum, color) => sum + contrastOnWhite(color), 0) / list.length;
  return average(colors) < average(DEFAULT_QR_STYLE.colors) - 0.01;
}
