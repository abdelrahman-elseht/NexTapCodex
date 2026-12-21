// Owns the look-alike round of the photo step (owner decision 2026-12-21: look-alikes must still be placed automatically, with no wrong placement): a photo still not placed
// after the walk and the elimination round is asked its look-alike set's questions (photo-keys.ts) by d1 in one call. Pure apart from the `ask` and `setsOf` calls the batch
// supplies; excludes the batch, the second opinion and the assignment (product-photos.ts, photo-assign.ts).
import { gate, type ClosedAnswer, type ClosedQuestion } from "../bot/models";
import type { OnboardingImage } from "./menu";
import type { Claim } from "./photo-assign";
import { keyQuestions, survivors, type LookalikeSet } from "./photo-keys";
import type { TreeOutcome } from "./photo-tree";

/** A photo of the batch as the rounds after the walk see it. `asked`: the items of its elimination question. */
export interface RoundEntry { claim: Claim; outcome: TreeOutcome; treeKey: string; image: OnboardingImage; asked?: string[];
  /** The one item of its look-alike set that every answer d1 decided fits; placed only when GLM names it too. */ keyPick?: string;
  /** The look-alike set's items left by those answers when more than one is: the second opinion's first choices. */ narrowed?: string[] }

/** The items a photo still undecided may be: d1's likeliest first (its decided last level, the suggestion, the walk's likeliest), then its other candidates and the runner-up group's items. */
function poolOf(entry: RoundEntry): string[] {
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

