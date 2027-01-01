// Owns the bot's model boundary: the decision model (Liquid d1, closed questions only: it picks option ids and never
// writes text or ids of its own) and the text model (GLM Flash, only for wording that no list can hold), the confidence
// gate, and the stand-ins used until real keys exist. Excludes prompts' wording for a given step (questions.ts) and
// what the bot does with an answer (commands.ts).

export interface ClosedOption { id: string; label: string }
/** A question's own gate (see gate() below); absent means the default 0.85 / 0.2. `relative` also decides when the top answer holds at least `floor`
 *  and `times` the runner-up's confidence, for any one of its rules (owner idea 2026-12-21: 60% against 10-15% for the rest says more than 60% against 40%). */
export interface QuestionGate { minConfidence: number; minMargin: number; relative?: ReadonlyArray<{ floor: number; times: number }>;
  /** Options only the fixed gate may decide (the photo walk's "none of these": a clear lead for it threw away sure levels above, held-out run 2026-12-21). */ fixedOnly?: readonly string[];
  /** Options never counted as the runner-up (the photo walk's "can't tell which": a hedge, not a rival item; it took the lead's margin in 8 to 10 photos a run). */ notRivals?: readonly string[] }
export interface ClosedQuestion { id: string; prompt: string; options: ClosedOption[]; gate?: QuestionGate }
/** One question's options, most likely first, with the model's confidence (0 to 1). */
export interface ClosedAnswer { questionId: string; ranked: Array<{ optionId: string; confidence: number }> }

/** Input to the decision model: one message (text, voice note or image) and the independent questions about it, asked in
 *  one call so the message is counted once. */
export interface DecisionInput { text?: string; audio?: { bytes: ArrayBuffer; mimeType: string }; image?: { bytes: ArrayBuffer; mimeType: string }; questions: ClosedQuestion[];
  /** What the call is for ("menu.guard", "photo.walk" ...): carried to the usage meter so cost can be read per purpose; never sent to the model. */
  purpose?: string }

export interface DecisionModel { classify(input: DecisionInput): Promise<ClosedAnswer[]> }

export interface NewItemDraft { nameAr?: string | undefined; nameEn?: string | undefined; priceMinor?: number | undefined }
export interface TextModel {
  /** "ضيف كروسون زعتر بـ 45" into a name and a price; null when the text holds no item. JSON in a fixed shape, no tools. */
  extractNewItem(text: string): Promise<NewItemDraft | null>;
  /** A message with several commands, one string per command (each runs through the closed questions again). */
  splitCommands(text: string): Promise<string[]>;
  /** The missing language of a name (glossary first, this only for names it lacks). */
  translateName(name: string, to: "ar" | "en"): Promise<string | null>;
  /** An announcement in that language, `better`: written more clearly in its own. What it may say is checked by announcement-words.ts. */
  writeAnnouncement(words: string, to: "ar" | "en", better: boolean): Promise<string | null>;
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
  writeAnnouncement: async () => { throw new ModelUnavailableError("text"); },
};

export const GATE_MIN_CONFIDENCE = 0.85;
export const GATE_MIN_MARGIN = 0.2;

export type GateResult = { decided: true; optionId: string } | { decided: false; candidates: string[] };

/** Execute only when the top option reaches the question's minimum confidence and leads the next by its minimum margin
 *  (default 0.85 and 0.2); otherwise offer the top two or three as buttons (none when the model gave nothing usable).
 *  Options the question does not list are dropped, so a model can never introduce an id.
 *
 *  Rule for `question.gate`: a question may carry its own gate only where a wrong answer cannot change anything on the
 *  page. Every action question (intent, item, price and any other value that edits the menu) keeps the default. The
 *  menu-section question is the first user (0.5 / 0.2, `SECTION_GATE` in questions.ts): live d1 got the section right
 *  first in 13 of 15 item messages but decided it at 0.85 in only a quarter, and a wrong section only makes the item step
 *  (still 0.85 / 0.2) answer none, which falls back to the nearest-items question. The photo questions "can the menu page be read" and "what does the photo show" (onboarding/menu.ts) are the others (0.5 / 0.2): a wrong answer only changes a status or marks a page's rows unsure. The candidates threshold (0.2) is not per question. */
export function gate(question: ClosedQuestion, answer: ClosedAnswer | undefined): GateResult {
  const minConfidence = question.gate?.minConfidence ?? GATE_MIN_CONFIDENCE;
  const minMargin = question.gate?.minMargin ?? GATE_MIN_MARGIN;
  const allowed = new Set(question.options.map((option) => option.id));
  const ranked = (answer?.ranked ?? [])
    .filter((entry) => allowed.has(entry.optionId) && Number.isFinite(entry.confidence))
    .sort((a, b) => b.confidence - a.confidence);
  const top = ranked[0];
  const second = ranked.slice(1).find((entry) => !question.gate?.notRivals?.includes(entry.optionId));
  if (top && top.confidence >= minConfidence && top.confidence - (second?.confidence ?? 0) >= minMargin) return { decided: true, optionId: top.optionId };
  const relative = question.gate?.relative;
  if (top && !question.gate?.fixedOnly?.includes(top.optionId) && relative?.some((rule) => top.confidence >= rule.floor && top.confidence >= rule.times * Math.max(second?.confidence ?? 0, 0.01))) return { decided: true, optionId: top.optionId };
  return { decided: false, candidates: ranked.slice(0, 3).filter((entry) => entry.confidence >= 0.2).map((entry) => entry.optionId) };
}

export const GUARD_UNCLEAR = "unclear";
export type GuardVerdict = { verdict: "ok" } | { verdict: "refused"; reason: string } | { verdict: "unsure" };

/** What a guard question's answer means, the same everywhere a guard is asked (bot text, voice, typed names, photos, brand
 *  inputs): refuse only when a bad option (anything but `okId` and "unclear") itself passes the gate; `okId` passing the
 *  gate is ok; anything else, including "unclear" passing or no option passing, is unsure and is never a refusal. */
export function guardVerdict(question: ClosedQuestion, answer: ClosedAnswer | undefined, okId: string): GuardVerdict {
  const result = gate(question, answer);
  if (!result.decided) return { verdict: "unsure" };
  if (result.optionId === okId) return { verdict: "ok" };
  return result.optionId === GUARD_UNCLEAR ? { verdict: "unsure" } : { verdict: "refused", reason: result.optionId };
}
