// Owns the small steps the text and voice paths share: the menu as search items, asking the decision model (null when
// it is down), reading one gated answer, the guard alone for typed free text, and refusing with an audit row.
import { getCatalog } from "../domain/catalog";
import { ModelUnavailableError, gate, type ClosedAnswer, type ClosedQuestion, type DecisionInput, type DecisionModel } from "./models";
import { GUARD_NORMAL, guardQuestion } from "./questions";
import type { SearchItem } from "./item-search";
import type { ActionContext } from "./actions";
import { botText } from "./texts";

export async function menuItems(ctx: ActionContext): Promise<SearchItem[]> {
  const catalog = await getCatalog(ctx.db, { businessId: ctx.person.businessId, pageId: ctx.person.pageId }).catch(() => null);
  return (catalog?.products ?? []).map((product) => ({ id: product.id, title: product.title, priceMinor: product.priceMinor, options: product.options }));
}

export async function refuse(ctx: ActionContext, kind: "text" | "voice", reason: string): Promise<void> {
  await ctx.db.prepare(`INSERT INTO audit_events (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
    VALUES (?,?,'telegram.refused',?,'telegram_bot',?,'denied',?,?)`)
    .bind(crypto.randomUUID(), ctx.person.actor.identityId, ctx.person.businessId, ctx.person.membershipId, JSON.stringify({ kind, reason }), ctx.now.toISOString()).run();
  await ctx.telegram.sendMessage(ctx.person.chatId, botText.refused);
}

/** The guard alone, for free text the bot asked for. Model down: accepted (it is stored only as a validated name). */
export async function askGuardOnly(decision: DecisionModel, text: string): Promise<"ok" | "refused"> {
  try {
    const answers = await decision.classify({ text, questions: [guardQuestion] });
    const verdict = gate(guardQuestion, answers.find((answer) => answer.questionId === guardQuestion.id));
    return verdict.decided && verdict.optionId === GUARD_NORMAL ? "ok" : "refused";
  } catch (error) {
    if (error instanceof ModelUnavailableError) return "ok";
    throw error;
  }
}

export async function classify(decision: DecisionModel, input: DecisionInput): Promise<ClosedAnswer[] | null> {
  try { return await decision.classify(input); } catch (error) {
    if (error instanceof ModelUnavailableError) return null;
    throw error;
  }
}

export const answerOf = (answers: ClosedAnswer[], question: ClosedQuestion) => gate(question, answers.find((answer) => answer.questionId === question.id));
