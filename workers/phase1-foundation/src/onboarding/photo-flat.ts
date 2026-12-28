// Owns matching a photo uploaded into one menu category (owner decision 2026-12-21, from the fresh design, scripts/photo-eval/fresh.mjs): two looks by
// the decision model, names only. Look 1 ranks every item of the category (in an order shuffled per photo, since the model leans toward the first
// option) and, in the same call, asks each merged item's flavour; look 2 asks again over look 1's top 5 plus "none of these", in another order. The photo
// is placed only when both looks name the same item and look 2 gives it 0.85 or more with a 0.3 lead; "none of these" at 0.5 or more rejects it. Anything
// else goes to the owner as a one-tap choice: the items the model is torn between, its top pick first. Rescored on the fair and held-out runs: 25 of 44 and
// 13 to 15 of 17 placed, none wrong. Pure apart from the `ask` call; excludes the batch, the assignment and the more-photo check (product-photos.ts).
import { gate, type ClosedAnswer, type ClosedQuestion } from "../bot/models";
import { flavourQuestion, type flavoursOf } from "./photo-flavours";
import { NONE } from "./photo-tree";

export const FLAT_BAR = 0.85;
export const FLAT_LEAD = 0.3;
/** Look 2's choices from look 1. */
const SHORTLIST = 5;
/** "None of these" at this or more in look 2: the photo is not on this category's menu. */
const NONE_REJECTS = 0.5;
/** The owner's choice shows this many items (fewer only when the category has fewer). */
const CLOSE_MAX = 3;
const NONE_LABEL = "None of these: the photo shows a different food or drink";

export interface FlatItem { id: string; label: string }
export interface FlatResult {
  match: "auto" | "suggested" | "none";
  itemId?: string;
  /** Best first: the items the model is torn between (the itemId first when there is one). */
  candidates: string[];
  confidence: number;
  /** Look 1's flavour answers, per flavoured item: the decided choice and the likeliest one (to pre-select for the owner). */
  flavours: Map<string, { decided?: number; likeliest?: number }>;
}

const hash = (text: string) => { let h = 2166136261; for (const ch of text) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
/** A seeded order: the same photo gets the same order (a run can be repeated), and two looks get two different orders. */
export function shuffled<T>(list: readonly T[], salt: string): T[] {
  let s = hash(salt);
  const rand = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) { const j = Math.floor(rand() * (i + 1)); [out[i], out[j]] = [out[j]!, out[i]!]; }
  return out;
}

const ranked = (answers: readonly ClosedAnswer[] | null, id: string, allowed: ReadonlySet<string>) =>
  [...(answers?.find((answer) => answer.questionId === id)?.ranked ?? [])].filter((entry) => allowed.has(entry.optionId) && Number.isFinite(entry.confidence)).sort((a, b) => b.confidence - a.confidence);

// `expected`: the items the owner added the photo for (a part of a big section). The whole category is still asked, in the same
// two calls; those items are only listed first in look 1 and take most of look 2's places.
const EXPECTED_PLACES = 4;
const expectedFirst = <T extends { id: string }>(list: readonly T[], expected: ReadonlySet<string> | undefined) =>
  expected?.size ? [...list.filter((item) => expected.has(item.id)), ...list.filter((item) => !expected.has(item.id))] : [...list];

/** Look 2's items: look 1's best. With expected items, up to four of them and the best of the rest, so a photo added to the wrong part is still found. */
function shortlistOf(best: readonly FlatItem[], expected: ReadonlySet<string> | undefined): FlatItem[] {
  if (!expected?.size) return best.slice(0, SHORTLIST);
  const inside = best.filter((item) => expected.has(item.id)), outside = best.filter((item) => !expected.has(item.id));
  const own = inside.slice(0, Math.max(EXPECTED_PLACES, SHORTLIST - outside.length));
  return [...own, ...outside.slice(0, SHORTLIST - own.length)];
}

/** Look 1's item question: every item of the category, shuffled; a one-item category also gets "none of these" (the model refuses a one-option choice). */
export function lookOneQuestion(items: readonly FlatItem[], category: string, salt: string, expected?: ReadonlySet<string>): ClosedQuestion {
  return { id: "item", prompt: `Which item from the café's "${category}" menu category is shown in this photo?`,
    options: [...expectedFirst(shuffled(items, `${salt}|1`), expected).map((item) => ({ id: item.id, label: item.label })), ...(items.length < 2 ? [{ id: NONE, label: NONE_LABEL }] : [])] };
}
export function lookTwoQuestion(shortlist: readonly FlatItem[], category: string, salt: string): ClosedQuestion {
  return { id: "item2", prompt: `Which of these "${category}" menu items is shown in this photo?`,
    options: [...shuffled(shortlist, `${salt}|2`).map((item) => ({ id: item.id, label: item.label })), { id: NONE, label: NONE_LABEL }] };
}

/** The decision from the two looks' rankings (pure, tested on its own). */
export function decideFlat(look1: ReadonlyArray<{ optionId: string; confidence: number }>, look2: ReadonlyArray<{ optionId: string; confidence: number }>): Omit<FlatResult, "flavours"> {
  const first = look2[0];
  const items2 = look2.filter((entry) => entry.optionId !== NONE);
  const top = items2[0] ?? look1.find((entry) => entry.optionId !== NONE);
  // the owner's buttons: always the top 3 (owner decision 2026-12-21: a cut relative to the top hid the right item on 5 photos), look 2's order first, then look 1's
  const candidates = [...items2, ...look1.filter((entry) => entry.optionId !== NONE)].map((entry) => entry.optionId).filter((id, at, all) => all.indexOf(id) === at).slice(0, CLOSE_MAX);
  if (!top) return { match: "none", candidates: [], confidence: 0 };
  if (first?.optionId === NONE && first.confidence >= NONE_REJECTS) return { match: "none", candidates, confidence: 0 };
  const lead = (first?.confidence ?? 0) - (look2[1]?.confidence ?? 0);
  if (first && first.optionId !== NONE && look1[0]?.optionId === first.optionId && first.confidence >= FLAT_BAR && lead >= FLAT_LEAD) {
    return { match: "auto", itemId: first.optionId, candidates: [first.optionId, ...candidates.filter((id) => id !== first.optionId)], confidence: first.confidence };
  }
  return { match: "suggested", itemId: top.optionId, candidates: [top.optionId, ...candidates.filter((id) => id !== top.optionId)], confidence: top.confidence };
}

/** Look 1's questions for one photo: the item question and each flavoured item's flavour question (at most 6 flavours). The caller sends them in its first call. */
export function lookOne(items: readonly FlatItem[], category: string, salt: string, flavoured: ReturnType<typeof flavoursOf>, expected?: ReadonlySet<string>): ClosedQuestion[] {
  return [lookOneQuestion(items, category, salt, expected), ...items.flatMap((item) => { const found = flavoured.get(item.id); return found && found.flavours.length <= 6 ? [{ ...flavourQuestion(found.name, found.flavours), id: `flavour:${item.id}` }] : []; })];
}

/** Look 2 from look 1's answers, then the decision. `ask` sends look 2's question with the photo (null: the model is down, and the decision uses look 1 alone, never auto). */
export async function finishFlat(items: readonly FlatItem[], category: string, salt: string, questions: readonly ClosedQuestion[], look1: readonly ClosedAnswer[],
  ask: (questions: ClosedQuestion[]) => Promise<ClosedAnswer[] | null>, expected?: ReadonlySet<string>): Promise<FlatResult> {
  const ids = new Set([...items.map((item) => item.id), NONE]);
  const ranked1 = ranked(look1, "item", ids);
  const shortlist = shortlistOf(ranked1.flatMap((entry) => items.filter((item) => item.id === entry.optionId)), expected);
  const look2 = shortlist.length ? await ask([lookTwoQuestion(shortlist, category, salt)]) : [];
  const decided = decideFlat(ranked1, look2 ? ranked(look2, "item2", ids) : []);
  // always 3 to tap: a photo the model ranked few items for (or none, "not on the menu") gets the category's other items after the ranked ones (browser check 2026-12-22)
  decided.candidates = [...decided.candidates, ...expectedFirst(items, expected).map((item) => item.id).filter((id) => !decided.candidates.includes(id))].slice(0, CLOSE_MAX);
  const flavours = new Map<string, { decided?: number; likeliest?: number }>();
  for (const question of questions.filter((entry) => entry.id.startsWith("flavour:"))) {
    const answer = look1.find((entry) => entry.questionId === question.id);
    const best = ranked(look1, question.id, new Set(question.options.map((option) => option.id))).find((entry) => entry.optionId.startsWith("flavour:"));
    if (!answer || !best) continue;
    // the flavour question's own tight gate (0.9 and 0.3 ahead, "can't tell" never the runner-up): only then is it tagged without the owner
    const verdict = gate(question, answer);
    const sure = verdict.decided && verdict.optionId.startsWith("flavour:") ? Number(verdict.optionId.slice("flavour:".length)) : undefined;
    flavours.set(question.id.slice("flavour:".length), { ...(sure !== undefined ? { decided: sure } : {}), likeliest: Number(best.optionId.slice("flavour:".length)) });
  }
  return { ...decided, flavours };
}
