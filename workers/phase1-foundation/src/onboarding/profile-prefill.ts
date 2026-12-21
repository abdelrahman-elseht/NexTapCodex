// Owns the AI prefill of the owner wizard's page step (owner decisions 2026-12-20): from the owner's social-media screenshots, logo, cover photo and pasted
// text, it fills the page's name (Arabic and English), area, phone, WhatsApp, address and hours, each with a status, and names which photo looks like the logo
// and which like the cover (a plain photograph of the place or of food that d1 is sure is not a screenshot or a text graphic). Order of work: 1) the decision model's guard on every image and every text, and what each image is, before anything is read (a confident bad
// answer refuses everything, an unsure one does not); 2) the vision text model (GLM) only READS the free text of each image or text into a fixed JSON shape, one source at a time
// so every value keeps its source; 3) the decision model (d1) checks every read value against its own source with closed questions (is this the business's phone? is it clearly
// readable?) and decides placement; 4) the 0.85 gate: sure gives `ok`, anything below `unsure` (a confident "no" is dropped), a field nothing read is left out and never invented. A printed phone field may hold several numbers (bot/openrouter-parse.ts splits them into the phone and WhatsApp boxes). Phone and WhatsApp are always
// `unsure`: the owner must confirm a number. Owner text must also contain what was read from it. Links are never fetched. Nothing is saved: the owner reviews and applies the values.
// Models are injected. Excludes the route and the size limits (routes/owner-onboarding.ts), and the brand assistant (brand.ts).
import { gate, guardVerdict, ImageTooLargeError, ModelUnavailableError, type ClosedAnswer, type ClosedQuestion, type DecisionModel } from "../bot/models";
import { parseProfileFields } from "../bot/openrouter-parse";
import { guardQuestion } from "./brand";
import { IMAGE_KIND_GATE } from "./menu";
import type { RawProfileFieldId, RawProfileFields, VisionTextModel } from "./models";

export const PREFILL_FIELDS: readonly RawProfileFieldId[] = ["nameAr", "nameEn", "area", "phone", "whatsapp", "address", "hours"];
/** The owner must confirm a number, whatever the models say. */
const ALWAYS_UNSURE: ReadonlySet<RawProfileFieldId> = new Set(["phone", "whatsapp"]);
export const MAX_PREFILL_TEXTS = 3;
export const PREFILL_TEXT_MAX = 2000;

export interface PrefillInput { images: ReadonlyArray<{ mimeType: string; bytes: ArrayBuffer }>; texts: readonly string[]; batch: boolean }
export interface PrefillField { value: string; status: "ok" | "unsure"; source: { imageIndex: number } | null }
export interface PrefillResult {
  fields: Partial<Record<RawProfileFieldId, PrefillField>>;
  logoCandidate: { imageIndex: number } | null;
  coverCandidate: { imageIndex: number } | null;
  /** Photos that were not used: `unreadable_photo` (bigger than d1 reads) or `unrelated_photo` (d1 is sure it is not about the business). */
  skipped: Array<{ imageIndex: number; reason: "unreadable_photo" | "unrelated_photo" }>;
}
/** A confident bad guard answer on any input: nothing was read. `reason` is the guard option (`instructions` or `unrelated`); the text is never echoed. */
export type PrefillOutcome = { refused: true; reason: string } | ({ refused: false } & PrefillResult);

const kindQuestion: ClosedQuestion = { id: "kind", prompt: "What is this image?", gate: IMAGE_KIND_GATE, options: [
  { id: "social", label: "a screenshot of a social media page, profile, post or story" }, { id: "logo", label: "a logo" },
  { id: "place", label: "a photo of the business's own space: seating, counter, shop front or outside" }, { id: "food", label: "a photo of food or drinks" },
  { id: "other", label: "something else" }] };

const WHAT: Record<RawProfileFieldId, string> = { nameAr: "the business's own name, written in Arabic", nameEn: "the business's own name, written in English",
  area: "the neighbourhood or city where the business is", phone: "a phone number of this business for calls",
  whatsapp: "a WhatsApp number of this business", address: "the street address of this business", hours: "the opening hours of this business" };
/** A cover must be a real photograph: the kind question alone let a story, a highlight or a text graphic through as "a photo of the space or of food". */
const coverQuestion: ClosedQuestion = { id: "cover", prompt: "Is this a real photograph taken with a camera, with no overlaid headline, poster text, app screen or profile page?", gate: IMAGE_KIND_GATE, options: [
  { id: "photo", label: "yes, a plain photograph" }, { id: "graphic", label: "no, a graphic, poster or text design" }, { id: "screenshot", label: "no, a screenshot of an app or page" }] };
const choice = (id: string, prompt: string, options: Array<[string, string]>): ClosedQuestion => ({ id, prompt, options: options.map(([option, label]) => ({ id: option, label })) });
const fitQuestion = (field: RawProfileFieldId, value: string) => choice(`${field}:fit`, `Is ${JSON.stringify(value)} ${WHAT[field]}, as this content shows it?`, [["yes", "yes"], ["no", "no"], ["unclear", "not sure"]]);
const readQuestion = (field: RawProfileFieldId, value: string) => choice(`${field}:read`, `Is ${JSON.stringify(value)} printed here clearly and completely, exactly as written?`, [["yes", "yes"], ["partly", "partly"], ["no", "no"]]);

/** Letters and digits only, Arabic-Indic digits as Latin, case folded: for "does the owner's text contain what was read from it". */
const squash = (value: string) => value.toLowerCase().replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit))).replace(/[^\p{L}\p{N}]/gu, "");

type Source = { index: number; image: { mimeType: string; bytes: ArrayBuffer } } | { index: null; text: string };
interface Seen { source: Source; kind: { id: string; confidence: number } | null; read: boolean }
interface Candidate { field: RawProfileFieldId; value: string; status: "ok" | "unsure"; source: Source; score: number; order: number }

const topOf = (answers: ClosedAnswer[], question: ClosedQuestion) => {
  const decided = gate(question, answers.find((answer) => answer.questionId === question.id));
  return decided.decided ? { id: decided.optionId, confidence: answers.find((answer) => answer.questionId === question.id)!.ranked.find((entry) => entry.optionId === decided.optionId)?.confidence ?? 0 } : null;
};
const confidenceOf = (answers: ClosedAnswer[], questionId: string, optionId: string) => answers.find((answer) => answer.questionId === questionId)?.ranked.find((entry) => entry.optionId === optionId)?.confidence ?? 0;

export async function prefillProfile(models: { decision: DecisionModel; vision: VisionTextModel }, input: PrefillInput): Promise<PrefillOutcome> {
  const texts = input.texts.map((text) => text.trim().slice(0, PREFILL_TEXT_MAX)).filter(Boolean).slice(0, MAX_PREFILL_TEXTS);
  const sources: Source[] = [...input.images.map((image, index): Source => ({ index, image })), ...texts.map((text): Source => ({ index: null, text }))];
  const skipped: PrefillResult["skipped"] = [];
  // 1) the guard (and what each image is) on every input, before anything is read
  const seen = await Promise.all(sources.map(async (source): Promise<Seen | { refused: string } | null> => {
    let answers: ClosedAnswer[];
    try {
      answers = await models.decision.classify("image" in source ? { image: source.image, questions: [guardQuestion, kindQuestion], purpose: "profile.guard" } : { text: source.text, questions: [guardQuestion], purpose: "profile.guard" });
    } catch (error) {
      if (error instanceof ImageTooLargeError && source.index !== null) { skipped.push({ imageIndex: source.index, reason: "unreadable_photo" }); return null; }
      throw error;
    }
    const guard = guardVerdict(guardQuestion, answers.find((answer) => answer.questionId === "guard"), "clean");
    if (guard.verdict === "refused") return { refused: guard.reason };
    const kind = "image" in source ? topOf(answers, kindQuestion) : null;
    if (kind?.id === "other") skipped.push({ imageIndex: source.index!, reason: "unrelated_photo" });
    return { source, kind, read: kind?.id !== "other" && kind?.id !== "food" };
  }));
  const refusal = seen.find((entry): entry is { refused: string } => entry !== null && "refused" in entry);
  if (refusal) return { refused: true, reason: refusal.refused };
  const used = seen.filter((entry): entry is Seen => entry !== null && !("refused" in entry));
  // 2) GLM reads each source's free text into the fixed shape; 3) d1 checks every read value against that same source
  const candidates = (await Promise.all(used.filter((entry) => entry.read).map(async (entry, order) => {
    const source = entry.source;
    const raw = parseProfileFields(await models.vision.readProfileFields("image" in source ? { image: source.image } : { text: source.text }, { batch: input.batch }));
    const found = PREFILL_FIELDS.flatMap((field) => {
      const value = (raw as RawProfileFields)[field];
      return value && (!("text" in source) || squash(source.text).includes(squash(value))) ? [{ field, value }] : [];
    });
    if (!found.length) return [];
    const questions = found.flatMap(({ field, value }) => "image" in source ? [fitQuestion(field, value), readQuestion(field, value)] : [fitQuestion(field, value)]);
    const answers = await models.decision.classify("image" in source ? { image: source.image, questions, purpose: "profile.review" } : { text: source.text, questions, purpose: "profile.review" });
    return found.flatMap(({ field, value }): Candidate[] => {
      const fit = topOf(answers, fitQuestion(field, value)), read = "image" in source ? topOf(answers, readQuestion(field, value)) : { id: "yes", confidence: 1 };
      if (fit?.id === "no") return []; // d1 is sure this is not that fact about the business: never offered
      const sure = fit?.id === "yes" && read?.id === "yes" && !ALWAYS_UNSURE.has(field);
      return [{ field, value, status: sure ? "ok" : "unsure", source, order,
        score: confidenceOf(answers, `${field}:fit`, "yes") + ("image" in source ? confidenceOf(answers, `${field}:read`, "yes") : 1) }];
    });
  }))).flat();
  // 4) one value per field: sure before unsure, then the better score, then the earlier input; another sure value that disagrees makes the winner unsure
  const fields: PrefillResult["fields"] = {};
  for (const field of PREFILL_FIELDS) {
    const mine = candidates.filter((candidate) => candidate.field === field).sort((a, b) => Number(b.status === "ok") - Number(a.status === "ok") || b.score - a.score || a.order - b.order);
    const best = mine[0];
    if (!best) continue;
    const disputed = mine.some((other) => other !== best && other.status === "ok" && squash(other.value) !== squash(best.value));
    fields[field] = { value: best.value, status: disputed ? "unsure" : best.status, source: best.source.index === null ? null : { imageIndex: best.source.index } };
  }
  // a name read only in Latin letters gets an Arabic version written by the writer model (a transliteration of a brand name, a translation of an ordinary word): always unsure, the owner confirms it.
  // The input is the name that already passed the guard and d1's checks above; the answer is Arabic letters only (parseArabicName), never the Latin text copied.
  if (!fields.nameAr && fields.nameEn) {
    try {
      const arabic = await models.vision.suggestArabicName(fields.nameEn.value, { batch: input.batch });
      if (arabic) fields.nameAr = { value: arabic, status: "unsure", source: fields.nameEn.source };
    } catch (error) {
      if (!(error instanceof ModelUnavailableError)) throw error;
    }
  }
  // the logo and the cover are the images d1 is sure about, the best of each; a cover is a photo of the place, or else of food, and only one d1 is sure is a plain photograph (never a screenshot or a text graphic)
  const pickKind = (ids: string[], keep: ReadonlySet<number> | null = null) => used.flatMap((entry) => entry.kind && ids.includes(entry.kind.id) && entry.source.index !== null && (!keep || keep.has(entry.source.index)) ? [{ index: entry.source.index, id: entry.kind.id, confidence: entry.kind.confidence }] : [])
    .sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id) || b.confidence - a.confidence || a.index - b.index)[0];
  const photoChecks = await Promise.all(used.flatMap((entry) => entry.kind && ["place", "food"].includes(entry.kind.id) && "image" in entry.source ? [(async () => {
    const source = entry.source as Extract<Source, { image: unknown }>;
    const answers = await models.decision.classify({ image: source.image, questions: [coverQuestion], purpose: "profile.cover" });
    return topOf(answers, coverQuestion)?.id === "photo" ? [source.index] : [];
  })()] : []));
  const logo = pickKind(["logo"]), cover = pickKind(["place", "food"], new Set(photoChecks.flat()));
  return { refused: false, fields, logoCandidate: logo ? { imageIndex: logo.index } : null, coverCandidate: cover ? { imageIndex: cover.index } : null, skipped: skipped.sort((a, b) => a.imageIndex - b.imageIndex) };
}
