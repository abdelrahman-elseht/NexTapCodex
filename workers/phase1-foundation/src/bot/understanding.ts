// Owns the small steps the text and voice paths share: the menu (items with their sections) as search items, asking the
// decision model (null when it is down), reading one gated answer, the guard's verdict (refuse only on a confident bad
// answer), the guard alone for typed free text, and refusing with an audit row.
import { getCatalog } from "../domain/catalog";
import { ModelUnavailableError, gate, guardVerdict, type ClosedAnswer, type ClosedQuestion, type DecisionInput, type DecisionModel, type GuardVerdict } from "./models";
import { GUARD_NORMAL, guardQuestion, intentQuestion, type Intent } from "./questions";
import type { MenuMap, SearchItem } from "./item-search";
import type { ActionContext } from "./chat";
import { botText } from "./texts";

export async function loadMenu(ctx: ActionContext): Promise<MenuMap> {
  const catalog = await getCatalog(ctx.db, { businessId: ctx.person.businessId, pageId: ctx.person.pageId }).catch(() => null);
  return { items: (catalog?.products ?? []).map((product) => ({ id: product.id, title: product.title, priceMinor: product.priceMinor, options: product.options, sectionIds: product.categoryIds })),
    sections: (catalog?.categories ?? []).map((category) => ({ id: category.id, title: category.title })) };
}

export async function menuItems(ctx: ActionContext): Promise<SearchItem[]> { return [...(await loadMenu(ctx)).items]; }

export async function refuse(ctx: ActionContext, kind: "text" | "voice", reason: string): Promise<void> {
  await ctx.db.prepare(`INSERT INTO audit_events (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
    VALUES (?,?,'telegram.refused',?,'telegram_bot',?,'denied',?,?)`)
    .bind(crypto.randomUUID(), ctx.person.actor.identityId, ctx.person.businessId, ctx.person.membershipId, JSON.stringify({ kind, reason }), ctx.now.toISOString()).run();
  await ctx.telegram.sendMessage(ctx.person.chatId, botText.refused);
}

/** The guard's answer in a call that asked it: ok, refused (a bad option passed the gate: reason is its id) or unsure. */
export const guardOf = (answers: ClosedAnswer[]): GuardVerdict => guardVerdict(guardQuestion, answers.find((answer) => answer.questionId === guardQuestion.id), GUARD_NORMAL);

const ACTION_INTENTS = new Set<Intent>(["sold_out", "back", "price", "hide_item", "new_item", "new_offer", "end_offer", "loyalty", "special_menu", "hours", "closed_today", "announcement", "bot_messages", "multiple", "undo", "help"]);

/** Whether a bot text or voice message goes on: the guard is ok, or it is unsure while the same call's intent question is
 *  decided as a real action intent (not unclear, not an intent the bot does not do yet), or is undecided with real action
 *  intents among its candidates (the owner then taps the intent buttons). Every action is a closed choice on the owner's
 *  own menu, a price or new item is confirmed first, and the rest can be undone, so an unsure guard alone must not stall
 *  an ordinary request. A refused guard never goes on. */
export function guardAllows(guard: GuardVerdict, answers: ClosedAnswer[]): boolean {
  if (guard.verdict === "ok") return true;
  if (guard.verdict === "refused") return false;
  const intent = answerOf(answers, intentQuestion);
  return (intent.decided ? [intent.optionId] : intent.candidates).some((id) => ACTION_INTENTS.has(id as Intent));
}

/** The guard alone, for free text the bot asked for. Model down: accepted (it is stored only as a validated name). */
export async function askGuardOnly(decision: DecisionModel, text: string): Promise<GuardVerdict> {
  try {
    return guardOf(await decision.classify({ text, questions: [guardQuestion], purpose: "bot.guard" }));
  } catch (error) {
    if (error instanceof ModelUnavailableError) return { verdict: "ok" };
    throw error;
  }
}

export async function classify(decision: DecisionModel, input: DecisionInput): Promise<ClosedAnswer[] | null> {
  try { return await decision.classify({ purpose: "bot.intent", ...input }); } catch (error) {
    if (error instanceof ModelUnavailableError) return null;
    throw error;
  }
}

export const answerOf = (answers: ClosedAnswer[], question: ClosedQuestion) => gate(question, answers.find((answer) => answer.questionId === question.id));
