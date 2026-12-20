// Owns the bot's model boundary: the decision model (Liquid d1, closed questions only: it picks option ids and never
// writes text or ids of its own) and the text model (GLM Flash, only for wording that no list can hold), the confidence
// gate, and the stand-ins used until real keys exist. Excludes prompts' wording for a given step (questions.ts) and
// what the bot does with an answer (commands.ts).

export interface ClosedOption { id: string; label: string }
export interface ClosedQuestion { id: string; prompt: string; options: ClosedOption[] }
/** One question's options, most likely first, with the model's confidence (0 to 1). */
export interface ClosedAnswer { questionId: string; ranked: Array<{ optionId: string; confidence: number }> }

/** Input to the decision model: one message (text, voice note or image) and the independent questions about it, asked in
 *  one call so the message is counted once. */
export interface DecisionInput { text?: string; audio?: { bytes: ArrayBuffer; mimeType: string }; image?: { bytes: ArrayBuffer; mimeType: string }; questions: ClosedQuestion[] }

export interface DecisionModel { classify(input: DecisionInput): Promise<ClosedAnswer[]> }

export interface NewItemDraft { nameAr?: string | undefined; nameEn?: string | undefined; priceMinor?: number | undefined }
export interface TextModel {
  /** "ضيف كروسون زعتر بـ 45" into a name and a price; null when the text holds no item. JSON in a fixed shape, no tools. */
  extractNewItem(text: string): Promise<NewItemDraft | null>;
  /** A message with several commands, one string per command (each runs through the closed questions again). */
  splitCommands(text: string): Promise<string[]>;
  /** The missing language of a name (glossary first, this only for names it lacks). */
  translateName(name: string, to: "ar" | "en"): Promise<string | null>;
}

export class ModelUnavailableError extends Error {
  constructor(readonly model: "decision" | "text") { super(`${model}_model_unavailable`); this.name = "ModelUnavailableError"; }
}

/** One photo is bigger than the decision model reads (D1_MAX_PATCHES). Not an outage: the model is fine, only this photo is skipped. */
export class ImageTooLargeError extends Error {
  constructor(readonly patches: number, readonly maxPatches: number) { super("image_too_large"); this.name = "ImageTooLargeError"; }
}

/** Until keys are provided (or while the provider is down) the bot runs on buttons, number patterns and exact names. */
export const unconfiguredDecisionModel: DecisionModel = { classify: async () => { throw new ModelUnavailableError("decision"); } };
export const unconfiguredTextModel: TextModel = {
  extractNewItem: async () => { throw new ModelUnavailableError("text"); },
  splitCommands: async () => { throw new ModelUnavailableError("text"); },
  translateName: async () => { throw new ModelUnavailableError("text"); },
};

export const GATE_MIN_CONFIDENCE = 0.85;
export const GATE_MIN_MARGIN = 0.2;

export type GateResult = { decided: true; optionId: string } | { decided: false; candidates: string[] };

/** Execute only when the top option is at least 0.85 and leads the next by at least 0.2; otherwise offer the top two or
 *  three as buttons (none when the model gave nothing usable). Options the question does not list are dropped, so a
 *  model can never introduce an id. */
export function gate(question: ClosedQuestion, answer: ClosedAnswer | undefined): GateResult {
  const allowed = new Set(question.options.map((option) => option.id));
  const ranked = (answer?.ranked ?? [])
    .filter((entry) => allowed.has(entry.optionId) && Number.isFinite(entry.confidence))
    .sort((a, b) => b.confidence - a.confidence);
  const [top, second] = ranked;
  if (top && top.confidence >= GATE_MIN_CONFIDENCE && top.confidence - (second?.confidence ?? 0) >= GATE_MIN_MARGIN) return { decided: true, optionId: top.optionId };
  return { decided: false, candidates: ranked.slice(0, 3).filter((entry) => entry.confidence >= 0.2).map((entry) => entry.optionId) };
}
