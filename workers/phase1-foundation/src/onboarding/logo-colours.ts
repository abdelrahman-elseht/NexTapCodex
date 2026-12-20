// Owns reading a logo's colours through the decision model when no browser did (owner request 2026-12-20): the Worker cannot decode a JPEG, and the
// Decisions API answers choice questions only (bot/openrouter.ts: ranked option ids with a probability, never text), so d1 cannot return hex strings. It is asked
// one closed question over a fixed list of colour swatches instead, and the `#rrggbb` values are ours: they come from the swatch table below, never from the model.
// The answer is cleaned like any other logo palette (template-rank.ts `cleanLogoColours`: valid hex, no duplicates, at most 6). Excludes the browser's own
// reading of the pixels (browser-media/logo-colours.ts) and what the colours are used for (template-rank.ts, brand.ts).
import type { ClosedAnswer, ClosedQuestion } from "../bot/models";
import { cleanLogoColours } from "./template-rank";

export const LOGO_COLOUR_QUESTION_ID = "logo_colour";
/** A swatch counts as one of the logo's colours from this probability on, and at most this many are kept (one choice question: the probabilities share 1). */
export const LOGO_COLOUR_MIN_CONFIDENCE = 0.15;
export const LOGO_COLOUR_MAX_PICKS = 3;

/** The swatches d1 chooses among: a name d1 can judge and the representative colour we keep. */
export const LOGO_SWATCHES = [
  { id: "red", label: "red", hex: "#c62828" }, { id: "orange", label: "orange", hex: "#ef6c00" }, { id: "gold", label: "gold, mustard or yellow", hex: "#d4a73a" },
  { id: "lime", label: "lime or light green", hex: "#7cb342" }, { id: "green", label: "green", hex: "#2e7d32" }, { id: "dark_green", label: "dark green or olive", hex: "#1f3d2b" },
  { id: "teal", label: "teal or turquoise", hex: "#00897b" }, { id: "sky", label: "light blue", hex: "#4fa3e3" }, { id: "blue", label: "blue", hex: "#1e63c6" },
  { id: "navy", label: "navy or dark blue", hex: "#14213d" }, { id: "purple", label: "purple or violet", hex: "#6a1b9a" }, { id: "pink", label: "pink or magenta", hex: "#e0407f" },
  { id: "burgundy", label: "burgundy or maroon", hex: "#7b1e2b" }, { id: "brown", label: "brown or coffee", hex: "#6d4c41" }, { id: "cream", label: "cream, beige or sand", hex: "#e8d9b8" },
  { id: "grey", label: "grey or silver", hex: "#8a8a8a" }, { id: "black", label: "black or charcoal", hex: "#161616" }, { id: "white", label: "white", hex: "#ffffff" },
] as const;

export const logoColourQuestion: ClosedQuestion = { id: LOGO_COLOUR_QUESTION_ID,
  prompt: "Which colours is this logo made of? Judge the logo's own colours, most dominant first, and ignore a plain background behind it.",
  options: LOGO_SWATCHES.map((swatch) => ({ id: swatch.id, label: swatch.label })) };

/** The swatches' hex values for the likeliest options of d1's answer, most likely first; none when the answer is missing, empty or names an option that was not asked. */
export function logoColoursFromAnswer(answer: ClosedAnswer | undefined): string[] {
  const hexOf = new Map<string, string>(LOGO_SWATCHES.map((swatch) => [swatch.id, swatch.hex]));
  const ranked = (answer?.ranked ?? []).filter((entry) => hexOf.has(entry.optionId) && Number.isFinite(entry.confidence) && entry.confidence >= LOGO_COLOUR_MIN_CONFIDENCE)
    .sort((a, b) => b.confidence - a.confidence).slice(0, LOGO_COLOUR_MAX_PICKS);
  return cleanLogoColours(ranked.map((entry) => hexOf.get(entry.optionId)!));
}
