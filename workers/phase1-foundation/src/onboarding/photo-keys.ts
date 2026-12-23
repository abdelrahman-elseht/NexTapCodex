// Owns the look-alike questions of a menu section (owner decision 2026-12-21: look-alikes must still be placed automatically, with no wrong placement). Once per section
// the vision text model (GLM) names the sets of items that look alike in a photo (Latte, Flat White, Cappuccino; the San Sebastian flavours; the waffles) and, for each
// set, up to four questions about what a photo shows that tell them apart (foam height, layers, glass or cup, sauce or topping colour), each answer naming the items it
// fits. A photo still undecided after the walk is asked one set's questions by d1 in one call; every answer d1 decides rules out the items it does not fit, and an
// item left alone is the set's pick, which the batch only places when GLM's second opinion names it too (product-photos.ts). The model's answer is validated strictly
// (known item numbers only, every question must split its set, an item the model did not place in an answer is kept by that answer) and frozen per section like the
// grouping (photo-groups.ts GroupStore). Excludes the walk (photo-tree.ts) and the batch (product-photos.ts).
import type { ClosedQuestion } from "../bot/models";
import type { GroupItem, GroupStore } from "./photo-groups";
import type { VisionTextModel } from "./models";

export interface KeyQuestion { id: string; prompt: string; options: Array<{ id: string; label: string; items: string[] }> }
export interface LookalikeSet { id: string; items: string[]; questions: KeyQuestion[] }

export const KEY_SETS_MAX = 10;
const SET_ITEMS_MIN = 2, SET_ITEMS_MAX = 8, QUESTIONS_MAX = 4, OPTIONS_MIN = 2, OPTIONS_MAX = 4;
/** The option every key question also offers: a photo that does not show the answer rules nothing out. */
export const UNCLEAR = "unclear";
const plain = (value: unknown, max: number): string | null => {
  const text = typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  return text && text.length <= max && !/[<>{}]/.test(text) ? text : null;
};

/** The model's sets, with item numbers ("i3") turned into ids; anything outside the shape is dropped, a set left with no question that splits it is dropped whole. */
export function validateKeys(raw: unknown, items: readonly GroupItem[]): LookalikeSet[] {
  const idOf = (value: unknown) => typeof value === "string" && /^i\d{1,3}$/.test(value) ? items[Number(value.slice(1)) - 1]?.id : undefined;
  const sets = Array.isArray((raw as { sets?: unknown } | null)?.sets) ? (raw as { sets: unknown[] }).sets : [];
  const out: LookalikeSet[] = [];
  const used = new Set<string>();
  for (const entry of sets.slice(0, KEY_SETS_MAX)) {
    const record = (entry ?? {}) as { items?: unknown; questions?: unknown };
    const members = [...new Set((Array.isArray(record.items) ? record.items : []).map(idOf).filter((id): id is string => Boolean(id)))];
    // an item belongs to one set only, so a photo is asked one set's questions
    if (members.length < SET_ITEMS_MIN || members.length > SET_ITEMS_MAX || members.some((id) => used.has(id))) continue;
    const questions: KeyQuestion[] = [];
    for (const question of (Array.isArray(record.questions) ? record.questions : []).slice(0, QUESTIONS_MAX)) {
      const q = (question ?? {}) as { q?: unknown; options?: unknown };
      const prompt = plain(q.q, 160);
      const options = (Array.isArray(q.options) ? q.options : []).slice(0, OPTIONS_MAX).flatMap((option, index) => {
        const o = (option ?? {}) as { label?: unknown; items?: unknown };
        const label = plain(o.label, 80);
        const fits = [...new Set((Array.isArray(o.items) ? o.items : []).map(idOf).filter((id): id is string => Boolean(id) && members.includes(id!)))];
        return label && fits.length ? [{ id: `a${index}`, label, items: fits }] : [];
      });
      if (!prompt || options.length < OPTIONS_MIN) continue;
      // an item no answer names is kept by every answer: the model did not say how it looks, so it is never ruled out
      const named = new Set(options.flatMap((option) => option.items));
      const whole = options.map((option) => ({ ...option, items: [...option.items, ...members.filter((id) => !named.has(id))] }));
      // a question splits its set only when some answer rules something out
      if (!whole.some((option) => option.items.length < members.length)) continue;
      questions.push({ id: `k${questions.length}`, prompt, options: whole });
    }
    if (!questions.length) continue;
    members.forEach((id) => used.add(id));
    out.push({ id: `s${out.length}`, items: members, questions });
  }
  return out;
}

/** A set's questions as d1 closed questions, each with "cannot tell from the photo". */
export function keyQuestions(set: LookalikeSet): ClosedQuestion[] {
  return set.questions.map((question) => ({ id: `key:${set.id}:${question.id}`, prompt: question.prompt,
    options: [...question.options.map((option) => ({ id: option.id, label: option.label })), { id: UNCLEAR, label: "cannot tell from the photo" }] }));
}

/** The set's items that fit every decided answer (`decided`: question id to the option d1 decided, or null when it decided nothing). */
export function survivors(set: LookalikeSet, decided: ReadonlyMap<string, string | null>): string[] {
  return set.items.filter((id) => set.questions.every((question) => {
    const picked = decided.get(`key:${set.id}:${question.id}`);
    if (!picked || picked === UNCLEAR) return true;
    return question.options.find((option) => option.id === picked)?.items.includes(id) ?? true;
  }));
}

async function hashOf(items: readonly GroupItem[]): Promise<string> {
  const text = `keys-v2|${JSON.stringify(items.map((item) => [item.id, item.en ?? "", item.ar ?? "", item.description ?? ""]).sort((a, b) => a[0]! < b[0]! ? -1 : 1))}`;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
const cache = new Map<string, LookalikeSet[]>();
export const clearKeyCache = () => cache.clear();

/** The section's look-alike sets: from the isolate's cache, else the stored raw answer, else one model call; no model or an unusable answer is no sets (the batch goes on as before). */
export async function sectionKeys(items: readonly GroupItem[], vision: Pick<VisionTextModel, "writeLookalikeKeys"> | undefined, store?: GroupStore): Promise<LookalikeSet[]> {
  if (items.length < SET_ITEMS_MIN) return [];
  const key = await hashOf(items);
  const hit = cache.get(key);
  if (hit) return hit;
  let raw: unknown = null;
  try { const text = await store?.get(`photo-keys:${key}`); raw = text ? JSON.parse(text) : null; } catch { raw = null; }
  let sets = raw ? validateKeys(raw, items) : [];
  if (!raw && vision?.writeLookalikeKeys) {
    raw = await vision.writeLookalikeKeys(items.slice(0, 60).map((item) => ({ id: item.id, ...(item.en ? { en: item.en } : {}), ...(item.ar ? { ar: item.ar } : {}), ...(item.description ? { description: item.description } : {}) })), { batch: false }).catch(() => null);
    sets = validateKeys(raw, items);
    if (sets.length) await store?.put(`photo-keys:${key}`, JSON.stringify(raw)).catch(() => undefined);
  }
  if (cache.size > 100) cache.clear();
  cache.set(key, sets);
  return sets;
}
