// Owns the photo step for an item that comes in several flavours, toppings or colours (owner decision 2026-12-21: a family merged into one item with a choice,
// onboarding/flavour-families.ts). Any photo of it goes on the item; then, for each photo placed automatically, d1 is asked once which flavour it shows, with
// "can't tell which" and "a different dish" beside them, at the tight fixed gate (0.9 and 0.3 ahead, no lead rule: a flavour photo shown on the wrong choice is a
// wrong placement). Only a decided flavour tags the photo to that choice (the owner app shows it when a guest picks it); anything else leaves it on the item only.
// Pure apart from the `ask` call; excludes the walk (photo-tree.ts) and the batch (product-photos.ts).
import { gate, type ClosedAnswer, type ClosedQuestion } from "../bot/models";
import type { SearchItem } from "../bot/item-search";
import type { Claim } from "./photo-assign";
import { CANNOT_TELL, NONE } from "./photo-tree";

/** The choice group a merged family's flavours are in (flavour-families.ts FLAVOUR_GROUP_ID). */
const FLAVOUR_GROUP = "flavour";
/** More flavours than this are not asked: the walk's own limit on the choices in one question. */
const MAX_FLAVOURS = 6;
const FLAVOUR_GATE = { minConfidence: 0.9, minMargin: 0.3, notRivals: [CANNOT_TELL] } as const;

type Label = string | Record<string, string | undefined>;
const textOf = (label: Label | undefined, language: string): string | undefined => typeof label === "string" ? label : label?.[language] ?? label?.en ?? label?.ar;

/** Each item with a flavour choice: its name and its flavours' labels in choice order (`index` is the choice's place in the group). */
export function flavoursOf(items: readonly SearchItem[]): Map<string, { name: string; flavours: Array<{ index: number; label: string }> }> {
  const found = new Map<string, { name: string; flavours: Array<{ index: number; label: string }> }>();
  for (const item of items) {
    const group = (item.options ?? []).find((option): option is { id: string; values: unknown[] } => Boolean(option) && typeof option === "object" && (option as { id?: unknown }).id === FLAVOUR_GROUP && Array.isArray((option as { values?: unknown }).values));
    if (!group) continue;
    const flavours = group.values.flatMap((value, index) => {
      const label = value && typeof value === "object" && "label" in value ? (value as { label: Label }).label : value as Label;
      const text = textOf(label, "en") ?? textOf(label, "ar");
      return text?.trim() ? [{ index, label: [textOf(label, "en"), textOf(label, "ar")].filter((entry, at, all) => entry && all.indexOf(entry) === at).join(" / ").slice(0, 80) }] : [];
    });
    const name = item.title.en ?? item.title.ar ?? Object.values(item.title)[0];
    if (flavours.length >= 2 && name) found.set(item.id, { name, flavours });
  }
  return found;
}

/** The question for one item's flavours: each flavour, "can't tell which" and "a different dish". */
export function flavourQuestion(name: string, flavours: ReadonlyArray<{ index: number; label: string }>): ClosedQuestion {
  return { id: "flavour", gate: FLAVOUR_GATE, prompt: `The photo shows ${name}. Which flavour, topping or colour exactly?`,
    options: [...flavours.map((flavour) => ({ id: `flavour:${flavour.index}`, label: flavour.label })),
      { id: CANNOT_TELL, label: `${name}, but I can't tell which one (its flavour, topping or colour isn't visible)` }, { id: NONE, label: `not ${name}: a different dish or drink` }] };
}

/** For each photo placed automatically on a flavoured item, the choice it shows when d1 decides it (by the photo's place in the batch); three photos at a time. */
export async function flavourRound(claims: readonly Claim[], images: ReadonlyArray<{ bytes: ArrayBuffer; mimeType: string }>, flavoured: ReturnType<typeof flavoursOf>,
  ask: (image: { bytes: ArrayBuffer; mimeType: string }, question: ClosedQuestion) => Promise<ClosedAnswer[] | null>): Promise<Map<number, number>> {
  const jobs = claims.flatMap((claim, position) => {
    const item = claim.match === "auto" && claim.itemId ? flavoured.get(claim.itemId) : undefined;
    return item && item.flavours.length <= MAX_FLAVOURS ? [{ position, question: flavourQuestion(item.name, item.flavours) }] : [];
  });
  const chosen = new Map<number, number>();
  for (let start = 0; start < jobs.length; start += 3) {
    await Promise.all(jobs.slice(start, start + 3).map(async ({ position, question }) => {
      const answers = await ask(images[position]!, question).catch(() => null);
      const verdict = gate(question, answers?.find((answer) => answer.questionId === question.id));
      if (verdict.decided && verdict.optionId.startsWith("flavour:")) chosen.set(position, Number(verdict.optionId.slice("flavour:".length)));
    }));
  }
  return chosen;
}
