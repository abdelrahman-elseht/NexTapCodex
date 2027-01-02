// Owns which menu item the words of an offer mean: the menu guests see, an exact name first, then the decision model's closed item choice, and
// what is left becomes buttons (the caller's). Also whether the words name one size. Excludes the offers themselves (offers.ts, timed-offer-chat.ts).
import { shownItems } from "../domain/order-deal-edit";
import type { ActionContext } from "./chat";
import { planItemChoice, resolveItem } from "./item-choice";
import { exactMatches, normaliseName, type MenuMap, type SearchItem } from "./item-search";
import type { DecisionModel } from "./models";
import { guardQuestion, itemQuestion, optionPriceTargets, sectionQuestion } from "./questions";
import type { OfferSide } from "./session";
import { classify, guardOf, loadMenu } from "./understanding";

/** The menu cut to the items guests see now: only those can be in an offer. */
export async function shownMenu(ctx: ActionContext): Promise<MenuMap> {
  const shown = new Set((await shownItems(ctx.db, { businessId: ctx.person.businessId, pageId: ctx.person.pageId })).map((item) => item.id));
  const menu = await loadMenu(ctx);
  return { ...menu, items: menu.items.filter((item) => shown.has(item.id)) };
}

/** The item one side's words mean: an exact name, else the closed item choice, else buttons (`near`). */
export async function findItem(decision: DecisionModel, menu: MenuMap, side: OfferSide): Promise<OfferSide | "refused"> {
  const text = side.text!, exact = exactMatches(text, menu.items);
  if (exact.length === 1) return { ...side, itemId: exact[0]!.id };
  if (exact.length || !menu.items.length) return { ...side, near: exact.map((item) => item.id) };
  const plan = planItemChoice(menu, text, { section: sectionQuestion, item: itemQuestion }, { limit: 15, eager: true });
  const answers = await classify(decision, { text, questions: [guardQuestion, ...plan.first] });
  if (!answers) return side;
  if (guardOf(answers).verdict === "refused") return "refused";
  const choice = await resolveItem(plan, answers, (questions) => classify(decision, { text, questions }));
  return choice.kind === "item" ? { ...side, itemId: choice.id } : choice.kind === "candidates" ? { ...side, near: choice.ids } : side;
}

/** The words name a size or choice of the item: an offer counts every size, so it cannot be made as said. */
export function namesSize(text: string, item: SearchItem): boolean {
  const words = ` ${normaliseName(text)} `, title = normaliseName(Object.values(item.title).join(" "));
  return optionPriceTargets(item).some((target) => target.label.split(" / ").map(normaliseName)
    .some((label) => label && !title.includes(label) && (words.includes(` ${label} `) || words.includes(` ال${label} `))));
}
