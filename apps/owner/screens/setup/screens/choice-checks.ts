// Owns what the "choices" screen checks before it moves on and what it says is missing: a choice with no price (it would
// cost the customer nothing, so the owner is asked once), and a name not written in the screen's language. Pure: no screen,
// no network. The groups themselves are menu-choices.ts.
import { isPricedChoice, type Localized, type OptionChoice } from "@/apps/owner/screens/catalog/catalog-model";
import { extraOf, labelOf, slugOf, type ChoiceCard } from "./menu-choices";
import type { Lang } from "./menu-model";

/** One choice of one group in one section: what a typed price and a "keep it free" are remembered by. */
export const choiceKey = (sectionId: string, title: Partial<Localized>, choice: OptionChoice) =>
  `${sectionId}|${slugOf(title)}|${slugOf(labelOf(choice))}`;

export type Blank = { key: string; group: Partial<Localized>; label: Partial<Localized> };

/**
 * The choices of a section's ticked groups that have no price, so cost nothing extra, and were not yet said to be free.
 * Not among them: a menu item as a choice (it keeps its own price), a price that differs between items, the 0 the menu
 * itself set, and the one base choice of a "must pick one" group whose others are priced (Small beside Large).
 */
export function blanksIn(sectionId: string, cards: readonly ChoiceCard[], free: readonly string[]): Blank[] {
  return cards.filter((card) => card.on).flatMap((card) => {
    const { values, required, selection } = card.group;
    const blank = values.flatMap((choice, index) => {
      if (isPricedChoice(choice) && (choice.productId || (card.origin === "menu" && choice.priceMinorDelta === 0))) return [];
      return extraOf(choice) || card.varies.includes(index) ? [] : [choice];
    });
    if (required && selection !== "multi" && blank.length === 1 && values.some((choice) => extraOf(choice))) return [];
    return blank.map((choice) => ({ key: choiceKey(sectionId, card.group.title, choice), group: card.group.title, label: labelOf(choice) }))
      .filter((entry) => !free.includes(entry.key));
  });
}

const ARABIC = /[\u0600-\u06FF]/;
/** Whether a name is not written in this language: empty, or only a copy of the other language's words. */
export function lacks(text: Partial<Localized>, language: Lang): boolean {
  const own = text[language]?.trim();
  if (!own) return true;
  return own === text[language === "en" ? "ar" : "en"]?.trim() && ARABIC.test(own) !== (language === "ar");
}

/** The names of a card that the screen's language lacks: the group's, then its typed choices'. */
export function missingNames(card: ChoiceCard, language: Lang): string[] {
  return [card.group.title, ...card.group.values.filter((choice) => !(isPricedChoice(choice) && choice.productId)).map(labelOf)]
    .filter((text) => lacks(text, language))
    .map((text) => text[language === "en" ? "ar" : "en"] ?? "").filter(Boolean);
}
