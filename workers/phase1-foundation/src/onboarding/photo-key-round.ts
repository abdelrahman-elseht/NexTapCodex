// Owns the rounds after the walk that check one photo against another or a set of questions: the more-photo (same-dish) check and the look-alike round of the photo step (owner decision 2026-12-21: look-alikes must still be placed automatically, with no wrong placement): a photo still not placed
// after the walk and the elimination round is asked its look-alike set's questions (photo-keys.ts) by d1 in one call. Pure apart from the `ask` and `setsOf` calls the batch
// supplies; excludes the batch, the second opinion and the assignment (product-photos.ts, photo-assign.ts).
import { gate, type ClosedAnswer, type ClosedQuestion } from "../bot/models";
import type { OnboardingImage } from "./menu";
import type { Claim } from "./photo-assign";
import { keyQuestions, survivors, type LookalikeSet } from "./photo-keys";
import type { TreeOutcome } from "./photo-tree";

/** A photo of the batch as the rounds after the walk see it. `asked`: the items of its elimination question. */
export interface RoundEntry { claim: Claim; outcome: TreeOutcome; treeKey: string; image: OnboardingImage; asked?: string[]; /** The photo shows a drink (the kind question). */ drink?: boolean;
  /** The one item of its look-alike set that every answer d1 decided fits; placed only when GLM names it too. */ keyPick?: string;
  /** The look-alike set's items left by those answers when more than one is: the second opinion's first choices. */ narrowed?: string[] }

/** The items a photo still undecided may be: d1's likeliest first (its decided last level, the suggestion, the walk's likeliest), then its other candidates and the runner-up group's items. */
export function poolOf(entry: RoundEntry): string[] {
  const outcome = entry.outcome.kind === "suggest" ? entry.outcome : undefined;
  return [...new Set([...(entry.asked ?? []), ...(outcome?.leaf ? [outcome.leaf.id] : []), ...(entry.claim.itemId ? [entry.claim.itemId] : []), ...(outcome?.best ? [outcome.best.id] : []),
    ...entry.claim.candidates, ...(outcome?.rivals ?? []), ...(outcome?.ids ?? [])])];
}

export interface KeyStats { asked: number; picked: number; narrowed: number }
/** The look-alike round (owner decision 2026-12-21): each photo still not placed whose likely items sit in one of the section's look-alike sets is asked that set's questions by d1 in one call
 *  (foam, layers, glass, sauce colour ...). Decided answers rule items out; one item left is the photo's `keyPick` (suggested for it, and the second opinion may place it), two or more left narrow
 *  the second opinion's choices. A photo the walk found to show none of the items is never asked. */
export async function lookalikeRound(pending: RoundEntry[], assigned: readonly Claim[], setsOf: (treeKey: string) => Promise<LookalikeSet[]>, ask: (image: OnboardingImage, questions: ClosedQuestion[]) => Promise<ClosedAnswer[] | null>, concurrency: number): Promise<KeyStats> {
  const stats: KeyStats = { asked: 0, picked: 0, narrowed: 0 };
  const jobs = pending.map((entry, position) => ({ entry, position })).filter(({ entry, position }) => assigned[position]!.match !== "auto" && entry.outcome.kind === "suggest");
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, jobs.length) }, async () => {
    while (next < jobs.length) {
      const { entry } = jobs[next++]!;
      const pool = poolOf(entry);
      if (!pool.length) continue;
      const sets = await setsOf(entry.treeKey);
      const set = sets.find((candidate) => candidate.items.includes(pool[0]!)) ?? sets.find((candidate) => candidate.items.filter((id) => pool.includes(id)).length >= 2);
      if (!set) continue;
      const questions = keyQuestions(set);
      stats.asked++;
      const answers = await ask(entry.image, questions);
      if (!answers) continue;
      const decidedAnswers = new Map(questions.map((question) => { const verdict = gate(question, answers.find((answer) => answer.questionId === question.id)); return [question.id, verdict.decided ? verdict.optionId : null] as const; }));
      const left = survivors(set, decidedAnswers);
      if (left.length === 1 && pool.includes(left[0]!)) {
        stats.picked++;
        entry.keyPick = left[0]!;
        entry.claim = { ...entry.claim, match: "suggested", itemId: left[0]!, candidates: [left[0]!, ...pool.filter((id) => id !== left[0])].slice(0, 3), confidence: Math.max(entry.claim.confidence, 0.5) };
      } else if (left.length >= 2 && left.length < set.items.length) {
        stats.narrowed++;
        entry.narrowed = left;
      }
    }
  }));
  return stats;
}


/** A photo d1 barely leaned on whose look-alike answers left 2 or 3 items: GLM may pick among those, at this or more, and only the one d1's walk ranked first
 *  (eval59: the unplaced Lattes and Espressos were never put to GLM). GLM picking another of them, or being less sure, places nothing. */
export const SECOND_MIN_NARROWED = 0.85;
const NARROWED_MAX = 3;
export const narrowedPick = (entry: RoundEntry): string | undefined => entry.narrowed && entry.narrowed.length <= NARROWED_MAX ? poolOf(entry).find((id) => entry.narrowed!.includes(id)) : undefined;

/** A more photo stays automatic only when the vision model says, with SAME_DISH_CONFIDENCE or more, that it shows exactly the item its own photo of this batch shows; "no", unsure,
 *  a weaker answer, no answer or the model down make it a suggestion for that item, which the owner adds or skips. A more photo for an item whose own photo came earlier (the draft) keeps its decision.
 *  A suggested more photo whose own level was decided for that item (`leaf`, eval59 run 3: French Toast 0.99, Turkish coffee 0.92 and 0.98, Blueberry Waffle 0.97 left as suggestions) is
 *  checked the same way and becomes automatic on a sure "same". */
export const SAME_DISH_CONFIDENCE = 0.8;
/** For drinks: same-dish pairs of different coffees passed at 0.75 to 0.8 (pairs eval 2026-12-21: Latte and Cappuccino at 0.8, Latte, Cappuccino and Flat White,
 *  Espresso and Americano at 0.75; no food pair of different items reached 0.75), so a drink's more photo needs 0.9, which no different pair reached. */
export const SAME_DRINK_CONFIDENCE = 0.9;
const sameBar = (drink: boolean | undefined) => drink ? SAME_DRINK_CONFIDENCE : SAME_DISH_CONFIDENCE;
/** d1 named the item first with 0.8 or more at some level: its decided last level, the look-alike pick, or the last level's likeliest item. */
const EXTRA_TOP_MIN = 0.8;
const leafFor = (entry: RoundEntry | undefined, itemId: string | undefined) => Boolean(itemId) && (entry?.keyPick === itemId
  || (entry?.outcome.kind === "suggest" && (entry.outcome.leaf?.id === itemId || (entry.outcome.top?.id === itemId && (entry.outcome.top?.confidence ?? 0) >= EXTRA_TOP_MIN))));
/** The same-dish question; `anyFlavourOf` names an item that comes in several flavours or colours, for which any of them is the same item. */
export type SameDish = (first: OnboardingImage, second: OnboardingImage, anyFlavourOf?: string) => Promise<{ same: boolean | null; confidence: number } | null>;
/** `flavoured`: the items with a flavour or colour choice (a merged family), by name: their more photos are asked whether they show that item in any flavour. */
export async function checkMorePhotos(pending: RoundEntry[], assigned: Claim[], same: SameDish | undefined,
  earlier: ReadonlySet<string> = new Set(), flavoured: ReadonlyMap<string, string> = new Map()): Promise<Claim[]> {
  const owner = new Map<string, number>();
  assigned.forEach((claim, position) => { if (claim.match === "auto" && claim.itemId && !claim.reason) owner.set(claim.itemId, position); });
  // An item whose own photo the owner app placed in an earlier batch of this call (`earlier`): its photo isn't here, so a more photo the walk was sure of is a
  // suggestion the app checks against that photo (the photo pair route); before, it stayed automatic unchecked (eval59: 0056 and 0058 never got the check).
  assigned = assigned.map((claim, position) => claim.reason === "extra_photo" && claim.itemId && earlier.has(claim.itemId) && !owner.has(claim.itemId)
    && (claim.match === "auto" || (claim.match === "suggested" && leafFor(pending[position], claim.itemId))) ? { ...claim, match: "suggested", confirm: true } : claim);
  const checks = assigned.flatMap((claim, position) => (claim.match === "auto" || (claim.match === "suggested" && leafFor(pending[position], claim.itemId))) && claim.reason === "extra_photo" && claim.itemId && owner.has(claim.itemId)
    ? [{ position, main: owner.get(claim.itemId)!, promote: claim.match === "suggested", flavourOf: flavoured.get(claim.itemId) }] : []);
  if (!checks.length) return assigned;
  const next = [...assigned];
  for (let start = 0; start < checks.length; start += 3) {
    await Promise.all(checks.slice(start, start + 3).map(async ({ position, main, promote, flavourOf }) => {
      const answer = same ? await same(pending[main]!.image, pending[position]!.image, flavourOf).catch(() => null) : null;
      const claim = next[position]!;
      if (answer?.same === true && answer.confidence >= sameBar(pending[position]!.drink || pending[main]!.drink)) { if (promote) next[position] = { ...claim, match: "auto" }; return; }
      if (!promote) next[position] = { ...claim, match: "suggested" };
    }));
  }
  return next;
}


/** The photo pair route (POST photos/same): each extra photo against its item's own photo, which the owner app placed in an earlier batch of the same call.
 *  True only for a sure "same", the bar a more photo of one batch meets (higher for a drink); three at a time. */
export const SAME_PAIRS_MAX = 8;
export async function samePairs(pairs: ReadonlyArray<{ main: OnboardingImage; extra: OnboardingImage; drink?: boolean | undefined; anyFlavourOf?: string | undefined }>, same: SameDish | undefined): Promise<boolean[]> {
  const result: boolean[] = pairs.map(() => false);
  if (!same) return result;
  for (let start = 0; start < pairs.length; start += 3) {
    await Promise.all(pairs.slice(start, start + 3).map(async (pair, offset) => {
      const answer = await same(pair.main, pair.extra, pair.anyFlavourOf).catch(() => null);
      result[start + offset] = answer?.same === true && answer.confidence >= sameBar(pair.drink);
    }));
  }
  return result;
}
